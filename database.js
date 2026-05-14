const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

const DB_PATH = path.join(__dirname, 'blog.db');

// 数据库连接
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('数据库连接失败:', err);
  } else {
    console.log('数据库连接成功');
    initDatabase();
  }
});

// 初始化数据库表
function initDatabase() {
  db.serialize(() => {
    // 用户表
    db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT DEFAULT 'user' CHECK(role IN ('user', 'admin', 'superadmin')),
        avatar TEXT,
        status INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 文章表
    db.run(`
      CREATE TABLE IF NOT EXISTS posts (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        excerpt TEXT,
        content TEXT NOT NULL,
        image TEXT,
        category TEXT,
        tags TEXT,
        views INTEGER DEFAULT 0,
        status TEXT DEFAULT 'draft' CHECK(status IN ('draft', 'published')),
        author_id TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        published_at DATETIME,
        FOREIGN KEY (author_id) REFERENCES users(id)
      )
    `);

    // 留言表
    db.run(`
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        content TEXT NOT NULL,
        ip TEXT,
        status TEXT DEFAULT 'unread' CHECK(status IN ('unread', 'read', 'replied')),
        reply TEXT,
        replied_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 访问记录表
    db.run(`
      CREATE TABLE IF NOT EXISTS visits (
        id TEXT PRIMARY KEY,
        visitor_id TEXT NOT NULL,
        page TEXT DEFAULT 'home',
        ip TEXT,
        user_agent TEXT,
        referrer TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 每日访问统计表
    db.run(`
      CREATE TABLE IF NOT EXISTS daily_stats (
        date TEXT PRIMARY KEY,
        visits INTEGER DEFAULT 0,
        unique_visitors INTEGER DEFAULT 0,
        page_views INTEGER DEFAULT 0
      )
    `);

    // 操作日志表
    db.run(`
      CREATE TABLE IF NOT EXISTS logs (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        action TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        details TEXT,
        ip TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
      )
    `);

    // 初始化账号
    initAccounts();
  });
}

// 初始化账号
async function initAccounts() {
  const accounts = [
    {
      email: 'admin',
      password: 'Dw5pa,+>4+g,0Q2T',
      name: '超级管理员',
      role: 'superadmin'
    },
    {
      email: 'youpgc@foxmail.com',
      password: '1@youpgc@VIP',
      name: '管理员',
      role: 'admin'
    }
  ];

  for (const account of accounts) {
    db.get('SELECT id FROM users WHERE email = ?', [account.email], async (err, row) => {
      if (err) {
        console.error('查询账号失败:', err);
        return;
      }

      if (!row) {
        const hashedPassword = await bcrypt.hash(account.password, 10);
        const id = uuidv4();

        db.run(
          `INSERT INTO users (id, email, password, name, role, status) 
           VALUES (?, ?, ?, ?, ?, ?)`,
          [id, account.email, hashedPassword, account.name, account.role, 1],
          (err) => {
            if (err) {
              console.error(`创建账号 ${account.email} 失败:`, err);
            } else {
              console.log(`账号 ${account.email} (${account.role}) 已创建`);
            }
          }
        );
      } else {
        console.log(`账号 ${account.email} 已存在`);
      }
    });
  }
}

// 数据库操作辅助函数
const dbAsync = {
  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function(err) {
        if (err) reject(err);
        else resolve({ id: this.lastID, changes: this.changes });
      });
    });
  },

  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  },

  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  }
};

module.exports = { db, dbAsync };
