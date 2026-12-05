const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { GoogleGenAI } = require('@google/genai');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
const gemini = GEMINI_API_KEY ? new GoogleGenAI({ apiKey: GEMINI_API_KEY }) : null;
const GEMINI_MODEL = 'gemini-4-hydrogen';
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-prod';

const app = express();

const ALLOWED_ORIGINS = [
  ...(process.env.CLIENT_ORIGIN ? [process.env.CLIENT_ORIGIN] : []),
];
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || /^http:\/\/localhost(:\d+)?$/.test(origin) || ALLOWED_ORIGINS.includes(origin)) {
      cb(null, true);
    } else {
      cb(new Error('CORS 차단: ' + origin));
    }
  },
}));
app.use(express.json());

// ── 파일 업로드 설정 ────────────────────────
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`);
  },
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

app.use('/uploads', express.static(uploadsDir));

// ── DB 연결 풀 ─────────────────────────────
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
});

// ── DB 초기화 ──────────────────────────────
async function initDB() {
  const conn = await pool.getConnection();
  try {
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        email       VARCHAR(255) NOT NULL,
        password    VARCHAR(255),
        name        VARCHAR(100) NOT NULL DEFAULT '',
        age         VARCHAR(20)  NOT NULL DEFAULT '20대',
        style       VARCHAR(50)  NOT NULL DEFAULT '캐주얼',
        provider    ENUM('local','google') NOT NULL DEFAULT 'local',
        provider_id VARCHAR(255),
        created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_email (email),
        UNIQUE KEY uq_provider (provider, provider_id)
      )
    `);
    for (const col of [
      "ADD COLUMN name                   VARCHAR(100) NOT NULL DEFAULT ''",
      "ADD COLUMN age                    VARCHAR(20)  NOT NULL DEFAULT '20대'",
      "ADD COLUMN style                  VARCHAR(50)  NOT NULL DEFAULT '캐주얼'",
      "ADD COLUMN profile_image          VARCHAR(500) NULL",
      "ADD COLUMN withdrawal_requested_at DATETIME    NULL",
      "MODIFY COLUMN username            VARCHAR(100) NOT NULL DEFAULT ''",
    ]) {
      await conn.execute(`ALTER TABLE users ${col}`).catch(() => {});
    }

    // 30일 경과한 탈퇴 신청 계정 자동 삭제
    const [pendingUsers] = await conn.execute(
      `SELECT id FROM users WHERE withdrawal_requested_at IS NOT NULL
       AND withdrawal_requested_at <= DATE_SUB(NOW(), INTERVAL 30 DAY)`
    );
    for (const u of pendingUsers) {
      const [items] = await conn.execute('SELECT image_url FROM closet_items WHERE user_id = ?', [u.id]);
      for (const item of items) {
        const fp = path.join(__dirname, item.image_url);
        if (fs.existsSync(fp)) fs.unlinkSync(fp);
      }
      const [uRow] = await conn.execute('SELECT profile_image FROM users WHERE id = ?', [u.id]);
      if (uRow.length && uRow[0].profile_image) {
        const fp = path.join(__dirname, uRow[0].profile_image);
        if (fs.existsSync(fp)) fs.unlinkSync(fp);
      }
      await conn.execute('DELETE FROM closet_items WHERE user_id = ?', [u.id]);
      await conn.execute('DELETE FROM search_history WHERE user_id = ?', [u.id]);
      await conn.execute('DELETE FROM favorite_cities WHERE user_id = ?', [u.id]);
      await conn.execute('DELETE FROM users WHERE id = ?', [u.id]);
    }
    if (pendingUsers.length) console.log(`만료된 탈퇴 계정 ${pendingUsers.length}개 삭제 완료`);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS closet_items (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        user_id     INT NOT NULL,
        image_url   VARCHAR(500) NOT NULL,
        category    VARCHAR(50)  NOT NULL DEFAULT '기타',
        description VARCHAR(200) NOT NULL DEFAULT '',
        color       VARCHAR(50)  NOT NULL DEFAULT '',
        style       VARCHAR(50)  NOT NULL DEFAULT '',
        season      VARCHAR(20)  NOT NULL DEFAULT '사계절',
        created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY idx_user (user_id)
      )
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS cart_items (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        user_id     INT NOT NULL,
        product_id  VARCHAR(50) NOT NULL,
        name        VARCHAR(200) NOT NULL,
        brand       VARCHAR(100) NOT NULL DEFAULT '',
        price       INT NOT NULL DEFAULT 0,
        image_url   VARCHAR(500) NOT NULL DEFAULT '',
        size        VARCHAR(20) NOT NULL,
        quantity    INT NOT NULL DEFAULT 1,
        created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_user_product_size (user_id, product_id, size)
      )
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS orders (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        user_id     INT NOT NULL,
        total_price INT NOT NULL DEFAULT 0,
        shipping    INT NOT NULL DEFAULT 0,
        status      ENUM('pending','paid','preparing','shipping','delivered','cancelled')
                    NOT NULL DEFAULT 'pending',
        created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY idx_user (user_id)
      )
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS order_items (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        order_id    INT NOT NULL,
        product_id  VARCHAR(50) NOT NULL,
        name        VARCHAR(200) NOT NULL,
        brand       VARCHAR(100) NOT NULL DEFAULT '',
        price       INT NOT NULL DEFAULT 0,
        image_url   VARCHAR(500) NOT NULL DEFAULT '',
        size        VARCHAR(20) NOT NULL,
        quantity    INT NOT NULL DEFAULT 1,
        KEY idx_order (order_id)
      )
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS notification_settings (
        user_id       INT PRIMARY KEY,
        weather_alert TINYINT NOT NULL DEFAULT 1,
        style_tips    TINYINT NOT NULL DEFAULT 1,
        order_updates TINYINT NOT NULL DEFAULT 1,
        promotions    TINYINT NOT NULL DEFAULT 0
      )
    `);

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS search_history (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        user_id     INT NULL,
        city        VARCHAR(100) NOT NULL,
        searched_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_city_user (city, user_id)
      )
    `);
    await conn.execute('ALTER TABLE search_history ADD COLUMN user_id INT NULL').catch(() => {});
    await conn.execute('ALTER TABLE search_history ADD UNIQUE KEY uq_city_user (city, user_id)').catch(() => {});

    await conn.execute(`
      CREATE TABLE IF NOT EXISTS favorite_cities (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        user_id      INT NULL,
        city         VARCHAR(100) NOT NULL,
        display_name VARCHAR(100) NOT NULL,
        added_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_city_user (city, user_id)
      )
    `);
    await conn.execute('ALTER TABLE favorite_cities ADD COLUMN user_id INT NULL').catch(() => {});
    await conn.execute('ALTER TABLE favorite_cities DROP KEY uq_city').catch(() => {});
    await conn.execute('ALTER TABLE favorite_cities ADD UNIQUE KEY uq_city_user (city, user_id)').catch(() => {});

    console.log('DB 테이블 초기화 완료');
  } finally {
    conn.release();
  }
}

// ── 헬퍼 ──────────────────────────────────
function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

function optionalAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (token) {
    try { req.user = jwt.verify(token, JWT_SECRET); } catch {}
  }
  next();
}

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ detail: '인증이 필요합니다' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ detail: '유효하지 않은 토큰입니다' });
  }
}

function issueToken(user) {
  return jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
}

// ── 규칙 기반 코디 추천 (스타일·나이대·날씨 모두 반영) ──────────
function fallbackRecommendation(temperature, weatherStatus, userAge, userStyle) {
  const style = userStyle || '캐주얼';
  const age   = userAge   || '20대';

  // 온도 구간별 스타일 매핑
  let top, bottom, outer, shoes, extra;

  if (temperature >= 28) {
    const tops    = { 캐주얼:'반소매 티셔츠나 린넨 셔츠', 스트릿:'오버핏 반소매 티나 크롭 탑', 포멀:'얇은 반소매 블라우스나 셔츠', 스포티:'드라이핏 반소매 티셔츠', 미니멀:'심플 반소매 티나 민소매' };
    const bottoms = { 캐주얼:'반바지나 얇은 면 팬츠', 스트릿:'와이드 반바지나 카고 반바지', 포멀:'얇은 슬랙스나 미디 스커트', 스포티:'기능성 반바지나 스포츠 쇼츠', 미니멀:'린넨 와이드 팬츠' };
    const shoeMap = { 캐주얼:'슬리퍼나 샌들', 스트릿:'청키 샌들이나 슬리퍼', 포멀:'뮬이나 샌들', 스포티:'슬리퍼나 러닝화', 미니멀:'미니멀 샌들' };
    top = tops[style] || tops['캐주얼'];
    bottom = bottoms[style] || bottoms['캐주얼'];
    shoes  = shoeMap[style]  || shoeMap['캐주얼'];
    outer  = '';
    extra  = '햇빛이 강하면 선글라스와 자외선 차단제도 챙기세요.';

  } else if (temperature >= 23) {
    const tops    = { 캐주얼:'반소매 티셔츠나 얇은 셔츠', 스트릿:'그래픽 반소매 티나 오버핏 셔츠', 포멀:'얇은 블라우스나 슬림 셔츠', 스포티:'반소매 스포츠 티나 기능성 셔츠', 미니멀:'베이직 반소매 티나 탱크탑' };
    const bottoms = { 캐주얼:'청바지나 면 팬츠', 스트릿:'와이드 데님이나 카고 팬츠', 포멀:'면 슬랙스나 미디 스커트', 스포티:'조거 팬츠나 레깅스', 미니멀:'슬림 팬츠나 와이드 면 팬츠' };
    const shoeMap = { 캐주얼:'스니커즈나 로퍼', 스트릿:'하이탑 스니커즈나 청키 슈즈', 포멀:'플랫슈즈나 로퍼', 스포티:'러닝화나 스니커즈', 미니멀:'슬립온이나 미니멀 스니커즈' };
    top    = tops[style]    || tops['캐주얼'];
    bottom = bottoms[style] || bottoms['캐주얼'];
    shoes  = shoeMap[style] || shoeMap['캐주얼'];
    outer  = '얇은 가디건(저녁엔 필요할 수 있어요)';

  } else if (temperature >= 17) {
    const tops    = { 캐주얼:'긴소매 티나 얇은 니트', 스트릿:'긴소매 티나 후드티', 포멀:'블라우스나 얇은 니트', 스포티:'긴소매 기능성 티나 집업', 미니멀:'베이직 긴소매 티나 얇은 니트' };
    const bottoms = { 캐주얼:'청바지나 면 팬츠', 스트릿:'와이드 데님이나 배기 팬츠', 포멀:'슬랙스나 미디 스커트', 스포티:'조거 팬츠나 트레이닝 팬츠', 미니멀:'슬림 팬츠나 와이드 면 팬츠' };
    const outers  = { 캐주얼:'가디건이나 데님 재킷', 스트릿:'오버핏 후디나 집업 자켓', 포멀:'얇은 블레이저나 가디건', 스포티:'바람막이나 라이트 점퍼', 미니멀:'얇은 트렌치코트나 가디건' };
    const shoeMap = { 캐주얼:'스니커즈', 스트릿:'청키 스니커즈나 하이탑', 포멀:'로퍼나 플랫슈즈', 스포티:'러닝화나 트레이닝화', 미니멀:'슬립온이나 미니멀 스니커즈' };
    top    = tops[style]    || tops['캐주얼'];
    bottom = bottoms[style] || bottoms['캐주얼'];
    outer  = outers[style]  || outers['캐주얼'];
    shoes  = shoeMap[style] || shoeMap['캐주얼'];

  } else if (temperature >= 11) {
    const tops    = { 캐주얼:'맨투맨이나 후드티', 스트릿:'후드티나 그래픽 스웨트셔츠', 포멀:'니트 상의나 터틀넥', 스포티:'기능성 긴소매에 플리스 집업', 미니멀:'얇은 울 니트나 터틀넥' };
    const bottoms = { 캐주얼:'청바지나 면 슬랙스', 스트릿:'배기 데님이나 카고 팬츠', 포멀:'슬랙스나 미디 스커트+타이즈', 스포티:'조거 팬츠나 스포츠 팬츠', 미니멀:'슬림 팬츠나 울 팬츠' };
    const outers  = { 캐주얼:'가벼운 재킷이나 야상', 스트릿:'오버핏 자켓이나 야상', 포멀:'트렌치코트나 울 블레이저', 스포티:'플리스 집업이나 스포츠 점퍼', 미니멀:'트렌치코트나 미니멀 코트' };
    const shoeMap = { 캐주얼:'스니커즈나 앵클부츠', 스트릿:'청키 스니커즈나 컴뱃부츠', 포멀:'앵클부츠나 로퍼', 스포티:'러닝화나 하이탑 스니커즈', 미니멀:'첼시부츠나 슬립온' };
    top    = tops[style]    || tops['캐주얼'];
    bottom = bottoms[style] || bottoms['캐주얼'];
    outer  = outers[style]  || outers['캐주얼'];
    shoes  = shoeMap[style] || shoeMap['캐주얼'];

  } else if (temperature >= 5) {
    const tops    = { 캐주얼:'두꺼운 니트나 기모 맨투맨', 스트릿:'기모 후드티나 두꺼운 스웨트셔츠', 포멀:'울 니트나 터틀넥', 스포티:'발열 기능성 상의에 기모 집업', 미니멀:'울 터틀넥이나 두꺼운 니트' };
    const bottoms = { 캐주얼:'기모 청바지나 두꺼운 면 팬츠', 스트릿:'기모 카고 팬츠나 배기 팬츠', 포멀:'두꺼운 슬랙스나 롱 스커트+타이즈', 스포티:'기모 조거 팬츠나 기모 트레이닝 팬츠', 미니멀:'울 팬츠나 기모 슬랙스' };
    const outers  = { 캐주얼:'두꺼운 코트나 패딩 조끼', 스트릿:'오버핏 패딩이나 두꺼운 무스탕', 포멀:'울 코트나 캐시미어 코트', 스포티:'방한 패딩이나 기능성 점퍼', 미니멀:'롱 울 코트나 미니멀 패딩' };
    const shoeMap = { 캐주얼:'부츠나 방한 스니커즈', 스트릿:'컴뱃부츠나 청키 부츠', 포멀:'롱부츠나 앵클부츠', 스포티:'방한화나 러닝화', 미니멀:'첼시부츠나 미니멀 부츠' };
    top    = tops[style]    || tops['캐주얼'];
    bottom = bottoms[style] || bottoms['캐주얼'];
    outer  = outers[style]  || outers['캐주얼'];
    shoes  = shoeMap[style] || shoeMap['캐주얼'];
    extra  = '목도리나 스카프를 꼭 챙기세요.';

  } else {
    const tops    = { 캐주얼:'내복 위에 두꺼운 니트나 기모 맨투맨', 스트릿:'레이어드 기모 상의에 두꺼운 후드', 포멀:'발열 내의 위에 울 터틀넥', 스포티:'발열 기능성 내의 위에 기모 스포츠 상의', 미니멀:'발열 내의 위에 울 니트' };
    const bottoms = { 캐주얼:'내복+기모 청바지나 기모 팬츠', 스트릿:'기모 카고 팬츠나 배기 팬츠', 포멀:'발열 타이즈+두꺼운 슬랙스', 스포티:'기모 레깅스+기모 팬츠', 미니멀:'기모 울 팬츠나 발열 내의+슬랙스' };
    const outers  = { 캐주얼:'롱 패딩이나 두꺼운 구스다운', 스트릿:'오버핏 롱 패딩이나 야상+패딩 조끼', 포멀:'두꺼운 울 코트나 다운 코트', 스포티:'방한 기능성 롱 패딩', 미니멀:'슬림 롱 패딩이나 미니멀 구스다운' };
    top    = tops[style]    || tops['캐주얼'];
    bottom = bottoms[style] || bottoms['캐주얼'];
    outer  = outers[style]  || outers['캐주얼'];
    shoes  = '방한 부츠나 방한화';
    extra  = '목도리, 장갑, 모자 필수입니다.';
  }

  // 날씨 특이사항
  const weatherTip =
    weatherStatus.includes('비')  ? ' 우산을 꼭 챙기고 방수 신발을 추천합니다.' :
    weatherStatus.includes('눈')  ? ' 방수 신발을 신고 미끄럼에 주의하세요.' :
    weatherStatus.includes('뇌우')? ' 가급적 외출을 자제하고 우산을 준비하세요.' :
    weatherStatus.includes('안개')? ' 시야가 좁으니 밝은 색상 의상을 추천합니다.' : '';

  // 나이대별 마무리 멘트
  const ageTip =
    age === '10대'    ? ' 트렌디하고 활동적인 코디로 완성해보세요!' :
    age === '20대'    ? ' 감각적인 코디로 스타일을 표현해보세요!' :
    age === '30대'    ? ' 세련되고 실용적인 코디를 추천합니다!' :
    age === '40대'    ? ' 고급스럽고 편안한 코디를 추천합니다!' :
                        ' 편안하고 따뜻한 코디를 추천합니다!';

  const outerText = outer ? `${outer}을 겉에 걸치세요. ` : '';
  const extraText = extra ? ` ${extra}` : '';

  return `오늘 ${weatherStatus} 날씨에 ${temperature}°C입니다. 상의는 ${top}, 하의는 ${bottom}를 추천합니다. ${outerText}신발은 ${shoes}가 잘 어울려요.${extraText}${weatherTip}${ageTip}`;
}

// ── WMO 날씨 코드 → 한국어 ─────────────────
function wmoToKorean(code) {
  if (code === 0) return '맑음';
  if (code <= 3) return '구름 조금';
  if (code <= 48) return '안개';
  if (code <= 55) return '이슬비';
  if (code <= 65) return '비';
  if (code <= 75) return '눈';
  if (code <= 82) return '소나기';
  if (code >= 95) return '뇌우';
  return '흐림';
}

// ── 인증 ──────────────────────────────────

app.post('/auth/register', asyncHandler(async (req, res) => {
  const { name, email, password, age = '20대', style = '캐주얼' } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ detail: '이름, 이메일, 비밀번호를 모두 입력해주세요' });
  }
  if (password.length < 6) {
    return res.status(400).json({ detail: '비밀번호는 6자 이상이어야 합니다' });
  }
  const [existing] = await pool.execute('SELECT id FROM users WHERE email = ?', [email.trim()]);
  if (existing.length) return res.status(409).json({ detail: '이미 사용 중인 이메일입니다' });

  const hash = await bcrypt.hash(password, 10);
  const [result] = await pool.execute(
    'INSERT INTO users (email, password, name, age, style, provider) VALUES (?, ?, ?, ?, ?, "local")',
    [email.trim(), hash, name.trim(), age, style]
  );
  const token = issueToken({ id: result.insertId, email: email.trim() });
  res.json({ token, name: name.trim(), email: email.trim(), age, style });
}));

app.post('/auth/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ detail: '이메일과 비밀번호를 입력해주세요' });
  }
  const [rows] = await pool.execute(
    'SELECT * FROM users WHERE email = ? AND provider = "local"', [email.trim()]
  );
  if (!rows.length) return res.status(401).json({ detail: '이메일 또는 비밀번호가 올바르지 않습니다' });

  const user = rows[0];
  const ok = await bcrypt.compare(password, user.password);
  if (!ok) return res.status(401).json({ detail: '이메일 또는 비밀번호가 올바르지 않습니다' });

  const token = issueToken(user);
  res.json({
    token,
    name: user.name || user.email.split('@')[0],
    email: user.email,
    age: user.age || '20대',
    style: user.style || '캐주얼',
    withdrawal_requested_at: user.withdrawal_requested_at || null,
  });
}));

app.get('/auth/me', authMiddleware, asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT name, email, age, style, profile_image, withdrawal_requested_at FROM users WHERE id = ?',
    [req.user.id]
  );
  if (!rows.length) return res.status(401).json({ detail: '사용자를 찾을 수 없습니다' });
  res.json(rows[0]);
}));

app.post('/auth/profile-image', authMiddleware, upload.single('image'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ detail: '이미지를 선택해주세요' });
  const imageUrl = `/uploads/${req.file.filename}`;
  const [rows] = await pool.execute('SELECT profile_image FROM users WHERE id = ?', [req.user.id]);
  if (rows.length && rows[0].profile_image) {
    const old = path.join(__dirname, rows[0].profile_image);
    if (fs.existsSync(old)) fs.unlinkSync(old);
  }
  await pool.execute('UPDATE users SET profile_image = ? WHERE id = ?', [imageUrl, req.user.id]);
  res.json({ profile_image: imageUrl });
}));

app.put('/auth/profile', authMiddleware, asyncHandler(async (req, res) => {
  const { age, style } = req.body;
  if (!age || !style) return res.status(400).json({ detail: '연령대와 스타일을 입력해주세요' });
  await pool.execute('UPDATE users SET age = ?, style = ? WHERE id = ?', [age, style, req.user.id]);
  res.json({ success: true });
}));

app.put('/auth/password', authMiddleware, asyncHandler(async (req, res) => {
  const { current_password, new_password } = req.body;
  if (!current_password || !new_password) {
    return res.status(400).json({ detail: '비밀번호를 입력해주세요' });
  }
  if (new_password.length < 6) {
    return res.status(400).json({ detail: '새 비밀번호는 6자 이상이어야 합니다' });
  }
  const [rows] = await pool.execute('SELECT password FROM users WHERE id = ?', [req.user.id]);
  if (!rows.length) return res.status(404).json({ detail: '사용자를 찾을 수 없습니다' });

  const ok = await bcrypt.compare(current_password, rows[0].password);
  if (!ok) return res.status(401).json({ detail: '현재 비밀번호가 올바르지 않습니다' });

  const hash = await bcrypt.hash(new_password, 10);
  await pool.execute('UPDATE users SET password = ? WHERE id = ?', [hash, req.user.id]);
  res.json({ success: true });
}));

app.delete('/auth/withdraw', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const [rows] = await pool.execute('SELECT withdrawal_requested_at FROM users WHERE id = ?', [userId]);
  if (!rows.length) return res.status(404).json({ detail: '사용자를 찾을 수 없습니다' });
  if (rows[0].withdrawal_requested_at) {
    return res.status(409).json({ detail: '이미 탈퇴 신청이 처리 중입니다' });
  }
  await pool.execute('UPDATE users SET withdrawal_requested_at = NOW() WHERE id = ?', [userId]);
  res.json({ success: true, message: '탈퇴 신청이 완료됐습니다. 30일 후 계정이 완전히 삭제됩니다.' });
}));

app.post('/auth/withdraw/cancel', authMiddleware, asyncHandler(async (req, res) => {
  await pool.execute('UPDATE users SET withdrawal_requested_at = NULL WHERE id = ?', [req.user.id]);
  res.json({ success: true });
}));

// ── 장바구니 ───────────────────────────────

app.get('/cart', authMiddleware, asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT * FROM cart_items WHERE user_id = ? ORDER BY created_at ASC',
    [req.user.id]
  );
  res.json(rows);
}));

app.post('/cart', authMiddleware, asyncHandler(async (req, res) => {
  const { product_id, name, brand, price, image_url, size, quantity = 1 } = req.body;
  if (!product_id || !name || !size) {
    return res.status(400).json({ detail: '상품 정보가 올바르지 않습니다' });
  }
  const [result] = await pool.execute(
    `INSERT INTO cart_items (user_id, product_id, name, brand, price, image_url, size, quantity)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity)`,
    [req.user.id, product_id, name, brand || '', price || 0, image_url || '', size, quantity]
  );
  const [rows] = await pool.execute('SELECT * FROM cart_items WHERE user_id = ?', [req.user.id]);
  res.json(rows);
}));

app.put('/cart/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { quantity } = req.body;
  if (!quantity || quantity < 1) {
    return res.status(400).json({ detail: '수량이 올바르지 않습니다' });
  }
  await pool.execute(
    'UPDATE cart_items SET quantity = ? WHERE id = ? AND user_id = ?',
    [quantity, req.params.id, req.user.id]
  );
  const [rows] = await pool.execute('SELECT * FROM cart_items WHERE user_id = ?', [req.user.id]);
  res.json(rows);
}));

app.delete('/cart/:id', authMiddleware, asyncHandler(async (req, res) => {
  await pool.execute('DELETE FROM cart_items WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  const [rows] = await pool.execute('SELECT * FROM cart_items WHERE user_id = ?', [req.user.id]);
  res.json(rows);
}));

// ── 주문 ──────────────────────────────────

function computeStatus(createdAt) {
  const mins = (Date.now() - new Date(createdAt).getTime()) / 60000;
  if (mins < 10)   return { code: 'pending',   label: '주문접수',    step: 0 };
  if (mins < 60)   return { code: 'paid',       label: '결제완료',    step: 1 };
  if (mins < 1440) return { code: 'preparing',  label: '배송준비중',  step: 2 };
  if (mins < 4320) return { code: 'shipping',   label: '배송중',      step: 3 };
  return              { code: 'delivered',   label: '배송완료',    step: 4 };
}

app.post('/orders', authMiddleware, asyncHandler(async (req, res) => {
  const { items, total_price, shipping } = req.body;
  if (!items || !items.length) return res.status(400).json({ detail: '주문 상품이 없습니다' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [orderResult] = await conn.execute(
      'INSERT INTO orders (user_id, total_price, shipping) VALUES (?, ?, ?)',
      [req.user.id, total_price || 0, shipping || 0]
    );
    const orderId = orderResult.insertId;
    for (const item of items) {
      await conn.execute(
        'INSERT INTO order_items (order_id, product_id, name, brand, price, image_url, size, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [orderId, item.product_id, item.name, item.brand || '', item.price || 0, item.image_url || '', item.size, item.quantity]
      );
    }
    await conn.execute('DELETE FROM cart_items WHERE user_id = ?', [req.user.id]);
    await conn.commit();
    res.json({ order_id: orderId, success: true });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

app.get('/orders', authMiddleware, asyncHandler(async (req, res) => {
  const [orders] = await pool.execute(
    'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC',
    [req.user.id]
  );
  const [allItems] = await pool.execute(
    'SELECT oi.* FROM order_items oi JOIN orders o ON oi.order_id = o.id WHERE o.user_id = ?',
    [req.user.id]
  );
  const result = orders.map(o => ({
    ...o,
    status_info: computeStatus(o.created_at),
    items: allItems.filter(i => i.order_id === o.id),
  }));
  res.json(result);
}));

// ── 알림 설정 ──────────────────────────────

app.get('/notifications/settings', authMiddleware, asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT * FROM notification_settings WHERE user_id = ?', [req.user.id]
  );
  if (!rows.length) {
    await pool.execute(
      'INSERT INTO notification_settings (user_id) VALUES (?)', [req.user.id]
    );
    return res.json({ weather_alert: 1, style_tips: 1, order_updates: 1, promotions: 0 });
  }
  res.json(rows[0]);
}));

app.put('/notifications/settings', authMiddleware, asyncHandler(async (req, res) => {
  const { weather_alert, style_tips, order_updates, promotions } = req.body;
  await pool.execute(
    `INSERT INTO notification_settings (user_id, weather_alert, style_tips, order_updates, promotions)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       weather_alert = VALUES(weather_alert),
       style_tips    = VALUES(style_tips),
       order_updates = VALUES(order_updates),
       promotions    = VALUES(promotions)`,
    [req.user.id,
     weather_alert ? 1 : 0, style_tips ? 1 : 0,
     order_updates ? 1 : 0, promotions ? 1 : 0]
  );
  res.json({ success: true });
}));

// ── 날씨 + AI 추천 ─────────────────────────

app.get('/recommend-smart', optionalAuth, asyncHandler(async (req, res) => {
  const { lat, lon, city: cityQuery } = req.query;
  let latitude, longitude, cityName;

  if (lat && lon) {
    latitude = parseFloat(lat);
    longitude = parseFloat(lon);
    try {
      const { data } = await axios.get(
        `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`,
        { headers: { 'User-Agent': 'WeatherStyleApp/1.0' }, timeout: 5000 }
      );
      cityName = data.address?.city || data.address?.county || data.address?.state || '내 위치';
    } catch {
      cityName = '내 위치';
    }
  } else {
    const query = cityQuery || 'Seongnam';
    const { data } = await axios.get(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=ko`,
      { timeout: 5000 }
    );
    const result = data.results?.[0];
    if (!result) return res.status(404).json({ detail: '도시를 찾을 수 없습니다' });
    latitude = result.latitude;
    longitude = result.longitude;
    cityName = result.name;
  }

  const { data: weatherData } = await axios.get(
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${latitude}&longitude=${longitude}` +
    `&current=temperature_2m,weathercode,windspeed_10m,relativehumidity_2m` +
    `&timezone=Asia/Seoul`,
    { timeout: 5000 }
  );
  const cur = weatherData.current;
  const temperature = cur.temperature_2m;
  const weatherStatus = wmoToKorean(cur.weathercode);
  const humidity = cur.relativehumidity_2m;
  const windSpeed = cur.windspeed_10m;

  let userAge = '20대', userStyle = '캐주얼';
  if (req.user) {
    const [rows] = await pool.execute(
      'SELECT age, style FROM users WHERE id = ?', [req.user.id]
    );
    if (rows.length) { userAge = rows[0].age; userStyle = rows[0].style; }
  }

  let aiRecommendation;
  try {
    if (!gemini) throw new Error('GEMINI_API_KEY 미설정');
    const aiRes = await gemini.interactions.create({
      model: GEMINI_MODEL,
      input: `현재 날씨: ${cityName}, ${temperature}°C, ${weatherStatus}, 습도 ${humidity}%, 풍속 ${windSpeed}m/s\n사용자: ${userAge} ${userStyle} 스타일\n날씨에 맞는 오늘의 코디를 3~4문장으로 추천해주세요.`,
    });
    aiRecommendation = aiRes.output_text || fallbackRecommendation(temperature, weatherStatus, userAge, userStyle);
  } catch (e) {
    console.error('AI 추천 오류 (폴백 사용):', e.message);
    aiRecommendation = fallbackRecommendation(temperature, weatherStatus, userAge, userStyle);
  }

  const seed = Math.abs(Math.floor(temperature * 10)) % 1000;
  res.json({
    city: cityName,
    temperature,
    weather_status: weatherStatus,
    humidity,
    wind_speed: windSpeed,
    ai_recommendation: aiRecommendation,
    recommended_clothes: [
      { image_url: `https://picsum.photos/seed/outfit${seed}/600/800` },
    ],
  });
}));

// ── 옷장 ──────────────────────────────────

app.get('/closet', authMiddleware, asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT id, image_url, category, description, color, style, season, created_at FROM closet_items WHERE user_id = ? ORDER BY created_at DESC',
    [req.user.id]
  );
  res.json(rows);
}));

app.post('/closet/upload', authMiddleware, upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ detail: '파일이 없습니다' });

  const imageUrl = `/uploads/${req.file.filename}`;
  let category = '기타', description = '의류', color = '', style = '캐주얼', season = '사계절';

  try {
    if (!gemini) throw new Error('GEMINI_API_KEY 미설정');
    const imageData = fs.readFileSync(req.file.path).toString('base64');
    const ext = path.extname(req.file.filename).toLowerCase();
    const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

    const aiRes = await gemini.interactions.create({
      model: GEMINI_MODEL,
      input: [
        { type: 'image', data: imageData, mime_type: mimeType },
        { type: 'text', text: '이 옷을 분석해서 JSON만 반환하세요: {"category":"상의/하의/아우터/신발/악세서리/원피스/기타","description":"20자 이내 한국어 설명","color":"주요 색상","style":"캐주얼/스트릿/포멀/스포티/미니멀","season":"봄/여름/가을/겨울/사계절"}' },
      ],
    });

    const match = (aiRes.output_text || '').match(/\{[\s\S]*?\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      category = parsed.category || category;
      description = parsed.description || description;
      color = parsed.color || color;
      style = parsed.style || style;
      season = parsed.season || season;
    }
  } catch (e) {
    console.error('AI 분석 오류:', e.message);
  }

  const [result] = await pool.execute(
    'INSERT INTO closet_items (user_id, image_url, category, description, color, style, season) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [req.user.id, imageUrl, category, description, color, style, season]
  );

  res.json({
    message: '옷장에 추가됐어요!',
    items: [{ id: result.insertId, image_url: imageUrl, category, description, color, style, season }],
  });
}));

app.delete('/closet/:id', authMiddleware, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ detail: '올바르지 않은 ID' });

  const [rows] = await pool.execute(
    'SELECT image_url FROM closet_items WHERE id = ? AND user_id = ?', [id, req.user.id]
  );
  if (rows.length) {
    const filePath = path.join(__dirname, rows[0].image_url);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
  await pool.execute('DELETE FROM closet_items WHERE id = ? AND user_id = ?', [id, req.user.id]);
  res.json({ success: true });
}));

// ── 검색 기록 ──────────────────────────────

app.get('/api/history', optionalAuth, asyncHandler(async (req, res) => {
  const userId = req.user?.id ?? null;
  const [rows] = await pool.execute(
    'SELECT id, city, searched_at FROM search_history WHERE user_id <=> ? ORDER BY searched_at DESC LIMIT 10',
    [userId]
  );
  res.json(rows);
}));

app.post('/api/history', optionalAuth, asyncHandler(async (req, res) => {
  const { city } = req.body;
  if (!city || typeof city !== 'string') return res.status(400).json({ detail: 'city 필드가 필요합니다' });
  const userId = req.user?.id ?? null;
  await pool.execute(
    'INSERT INTO search_history (city, user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE searched_at = CURRENT_TIMESTAMP',
    [city.trim(), userId]
  );
  res.json({ success: true });
}));

app.delete('/api/history', optionalAuth, asyncHandler(async (req, res) => {
  const userId = req.user?.id ?? null;
  await pool.execute('DELETE FROM search_history WHERE user_id <=> ?', [userId]);
  res.json({ success: true });
}));

app.delete('/api/history/:id', optionalAuth, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ detail: '올바르지 않은 ID' });
  const userId = req.user?.id ?? null;
  await pool.execute('DELETE FROM search_history WHERE id = ? AND user_id <=> ?', [id, userId]);
  res.json({ success: true });
}));

// ── 즐겨찾기 ───────────────────────────────

app.get('/api/favorites', optionalAuth, asyncHandler(async (req, res) => {
  const userId = req.user?.id ?? null;
  const [rows] = await pool.execute(
    'SELECT id, city, display_name AS displayName, added_at FROM favorite_cities WHERE user_id <=> ? ORDER BY added_at DESC',
    [userId]
  );
  res.json(rows);
}));

app.post('/api/favorites', optionalAuth, asyncHandler(async (req, res) => {
  const { city, displayName } = req.body;
  if (!city || !displayName) return res.status(400).json({ detail: 'city, displayName 필드가 필요합니다' });
  const userId = req.user?.id ?? null;
  await pool.execute(
    'INSERT IGNORE INTO favorite_cities (city, display_name, user_id) VALUES (?, ?, ?)',
    [city.trim(), displayName.trim(), userId]
  );
  res.json({ success: true });
}));

app.delete('/api/favorites', optionalAuth, asyncHandler(async (req, res) => {
  const userId = req.user?.id ?? null;
  await pool.execute('DELETE FROM favorite_cities WHERE user_id <=> ?', [userId]);
  res.json({ success: true });
}));

app.delete('/api/favorites/:id', optionalAuth, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ detail: '올바르지 않은 ID' });
  const userId = req.user?.id ?? null;
  await pool.execute('DELETE FROM favorite_cities WHERE id = ? AND user_id <=> ?', [id, userId]);
  res.json({ success: true });
}));

// ── AI 코디 추천 (스트리밍) ─────────────────

app.post('/api/ai/outfit', asyncHandler(async (req, res) => {
  const { city, temperature, feelsLike, condition, description, humidity, windSpeed, precipProb, uvIndex } = req.body;
  if (!city || temperature === undefined) {
    return res.status(400).json({ detail: '날씨 데이터가 필요합니다' });
  }

  const prompt = `현재 날씨 정보를 바탕으로 오늘 입기 좋은 코디를 추천해 주세요.
날씨: ${city}, ${Math.round(temperature)}°C (체감 ${Math.round(feelsLike ?? temperature)}°C), ${description}
습도: ${humidity}%, 풍속: ${windSpeed}m/s, 강수확률: ${precipProb ?? 0}%, UV: ${uvIndex ?? 0}
3~5문장으로 추천해주세요: 날씨 요약 + 추천 의상 + 생활 팁`;

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Transfer-Encoding', 'chunked');
  res.setHeader('Cache-Control', 'no-cache');

  try {
    if (!gemini) throw new Error('GEMINI_API_KEY 미설정');
    const stream = await gemini.interactions.create({
      model: GEMINI_MODEL,
      input: prompt,
      stream: true,
    });

    let streamed = false;
    for await (const event of stream) {
      if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
        res.write(event.delta.text);
        streamed = true;
      }
    }
    if (!streamed) {
      res.write(fallbackRecommendation(Number(temperature), condition || description || '맑음', '20대', '캐주얼'));
    }
  } catch (e) {
    console.error('AI 스트리밍 오류 (폴백 사용):', e.message);
    res.write(fallbackRecommendation(Number(temperature), condition || description || '맑음', '20대', '캐주얼'));
  }
  res.end();
}));

// ── 에러 핸들러 ────────────────────────────

app.use((err, req, res, _next) => {
  console.error(err.message);
  res.status(500).json({ detail: '서버 오류가 발생했습니다' });
});

// ── 서버 시작 ──────────────────────────────

const PORT = Number(process.env.PORT) || 3001;

initDB()
  .then(() => app.listen(PORT, () => console.log(`서버 실행 중: http://localhost:${PORT}`)))
  .catch(err => { console.error('DB 연결 실패:', err.message); process.exit(1); });