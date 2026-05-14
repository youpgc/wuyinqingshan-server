const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'wuyinqingshan-secret-key-2024';
const DATA_FILE = path.join(__dirname, 'data.json');

// 数据文件
let data = {
  users: [],
  posts: [],
  messages: [],
  visits: [],
  logs: []
};

// 加载数据
function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    }
  } catch (err) {
    console.log('初始化数据文件');
  }
  // 确保数组存在
  if (!data.users) data.users = [];
  if (!data.posts) data.posts = [];
  if (!data.messages) data.messages = [];
  if (!data.visits) data.visits = [];
  if (!data.logs) data.logs = [];
}

// 保存数据
function saveData() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// 初始化账号
async function initAccounts() {
  const accounts = [
    { email: 'admin', password: 'Dw5pa,+>4+g,0Q2T', name: '超级管理员', role: 'superadmin' },
    { email: 'youpgc@foxmail.com', password: '1@youpgc@VIP', name: '管理员', role: 'admin' }
  ];

  for (const account of accounts) {
    if (!data.users.find(u => u.email === account.email)) {
      const hashedPassword = await bcrypt.hash(account.password, 10);
      data.users.push({
        id: uuidv4(),
        email: account.email,
        password: hashedPassword,
        name: account.name,
        role: account.role,
        status: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
      console.log(`账号 ${account.email} (${account.role}) 已创建`);
    }
  }
  saveData();
}

// 中间件
app.use(cors({
  origin: ['https://wuyinqingshan.netlify.app', 'http://localhost:5173', 'http://localhost:3000'],
  credentials: true
}));
app.use(express.json());

// 获取客户端IP
const getClientIp = (req) => {
  return req.headers['x-forwarded-for'] || req.socket.remoteAddress;
};

// JWT认证中间件
const authenticate = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) {
      return res.status(401).json({ error: '未提供认证令牌' });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const user = data.users.find(u => u.id === decoded.userId && u.status === 1);
    
    if (!user) {
      return res.status(401).json({ error: '用户不存在或已被禁用' });
    }

    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ error: '认证失败' });
  }
};

// 权限检查中间件
const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: '权限不足' });
    }
    next();
  };
};

// 记录操作日志
const logAction = (userId, action, targetType, targetId, details, ip) => {
  data.logs.unshift({
    id: uuidv4(),
    user_id: userId,
    action,
    target_type: targetType,
    target_id: targetId,
    details,
    ip,
    created_at: new Date().toISOString()
  });
  // 只保留最近100条日志
  data.logs = data.logs.slice(0, 100);
  saveData();
};

// ========== 认证接口 ==========

// 登录
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    if (!email || !password) {
      return res.status(400).json({ error: '请输入账号和密码' });
    }

    const user = data.users.find(u => u.email === email);
    if (!user) {
      return res.status(401).json({ error: '账号不存在' });
    }

    if (user.status !== 1) {
      return res.status(401).json({ error: '账号已被禁用' });
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return res.status(401).json({ error: '密码错误' });
    }

    const token = jwt.sign(
      { userId: user.id, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        avatar: user.avatar
      }
    });
  } catch (error) {
    res.status(500).json({ error: '登录失败' });
  }
});

// 获取当前用户
app.get('/api/auth/me', authenticate, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      email: req.user.email,
      name: req.user.name,
      role: req.user.role,
      avatar: req.user.avatar
    }
  });
});

// 修改密码
app.put('/api/auth/password', authenticate, async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    
    const isValid = await bcrypt.compare(oldPassword, req.user.password);
    if (!isValid) {
      return res.status(401).json({ error: '原密码错误' });
    }

    req.user.password = await bcrypt.hash(newPassword, 10);
    req.user.updated_at = new Date().toISOString();
    saveData();

    logAction(req.user.id, 'change_password', 'user', req.user.id, '修改密码', getClientIp(req));
    res.json({ message: '密码修改成功' });
  } catch (error) {
    res.status(500).json({ error: '修改密码失败' });
  }
});

// ========== 用户管理 ==========

// 获取用户列表
app.get('/api/users', authenticate, requireRole('superadmin', 'admin'), (req, res) => {
  const users = data.users.map(u => ({
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    avatar: u.avatar,
    status: u.status,
    created_at: u.created_at,
    updated_at: u.updated_at
  }));
  res.json({ users });
});

// 创建用户
app.post('/api/users', authenticate, requireRole('superadmin'), async (req, res) => {
  try {
    const { email, password, name, role } = req.body;
    if (data.users.find(u => u.email === email)) {
      return res.status(400).json({ error: '账号已存在' });
    }
    
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = {
      id: uuidv4(),
      email,
      password: hashedPassword,
      name,
      role,
      status: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    data.users.push(user);
    saveData();

    logAction(req.user.id, 'create_user', 'user', user.id, `创建用户: ${email}`, getClientIp(req));
    res.json({ id: user.id, message: '用户创建成功' });
  } catch (error) {
    res.status(500).json({ error: '创建用户失败' });
  }
});

// 更新用户
app.put('/api/users/:id', authenticate, requireRole('superadmin'), (req, res) => {
  const user = data.users.find(u => u.id === req.params.id);
  if (!user) {
    return res.status(404).json({ error: '用户不存在' });
  }
  
  user.name = req.body.name;
  user.role = req.body.role;
  user.status = req.body.status;
  user.updated_at = new Date().toISOString();
  saveData();

  logAction(req.user.id, 'update_user', 'user', user.id, '更新用户信息', getClientIp(req));
  res.json({ message: '用户更新成功' });
});

// 删除用户
app.delete('/api/users/:id', authenticate, requireRole('superadmin'), (req, res) => {
  const index = data.users.findIndex(u => u.id === req.params.id);
  if (index !== -1) {
    data.users.splice(index, 1);
    saveData();
    logAction(req.user.id, 'delete_user', 'user', req.params.id, '删除用户', getClientIp(req));
  }
  res.json({ message: '用户删除成功' });
});

// ========== 文章管理 ==========

// 获取文章列表
app.get('/api/posts', (req, res) => {
  const { status, category, page = 1, limit = 10 } = req.query;
  let posts = [...data.posts];

  if (status) {
    posts = posts.filter(p => p.status === status);
  }
  if (category) {
    posts = posts.filter(p => p.category === category);
  }

  posts = posts
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice((page - 1) * limit, page * limit)
    .map(p => ({
      ...p,
      author_name: data.users.find(u => u.id === p.author_id)?.name || '未知'
    }));

  res.json({ posts });
});

// 获取单篇文章
app.get('/api/posts/:id', (req, res) => {
  const post = data.posts.find(p => p.id === req.params.id);
  if (!post) {
    return res.status(404).json({ error: '文章不存在' });
  }
  
  post.views = (post.views || 0) + 1;
  saveData();
  
  res.json({ 
    post: {
      ...post,
      author_name: data.users.find(u => u.id === post.author_id)?.name || '未知'
    }
  });
});

// 创建文章
app.post('/api/posts', authenticate, requireRole('admin', 'superadmin'), (req, res) => {
  const { title, excerpt, content, image, category, tags, status } = req.body;
  const post = {
    id: uuidv4(),
    title,
    excerpt,
    content,
    image,
    category,
    tags,
    views: 0,
    status,
    author_id: req.user.id,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    published_at: status === 'published' ? new Date().toISOString() : null
  };
  data.posts.push(post);
  saveData();

  logAction(req.user.id, 'create_post', 'post', post.id, `创建文章: ${title}`, getClientIp(req));
  res.json({ id: post.id, message: '文章创建成功' });
});

// 更新文章
app.put('/api/posts/:id', authenticate, requireRole('admin', 'superadmin'), (req, res) => {
  const post = data.posts.find(p => p.id === req.params.id);
  if (!post) {
    return res.status(404).json({ error: '文章不存在' });
  }

  Object.assign(post, req.body, {
    updated_at: new Date().toISOString(),
    published_at: req.body.status === 'published' ? (post.published_at || new Date().toISOString()) : null
  });
  saveData();

  logAction(req.user.id, 'update_post', 'post', post.id, `更新文章: ${post.title}`, getClientIp(req));
  res.json({ message: '文章更新成功' });
});

// 删除文章
app.delete('/api/posts/:id', authenticate, requireRole('admin', 'superadmin'), (req, res) => {
  const index = data.posts.findIndex(p => p.id === req.params.id);
  if (index !== -1) {
    const post = data.posts[index];
    data.posts.splice(index, 1);
    saveData();
    logAction(req.user.id, 'delete_post', 'post', req.params.id, `删除文章: ${post.title}`, getClientIp(req));
  }
  res.json({ message: '文章删除成功' });
});

// ========== 留言管理 ==========

// 提交留言
app.post('/api/messages', (req, res) => {
  const { name, email, content } = req.body;
  const message = {
    id: uuidv4(),
    name,
    email,
    content,
    ip: getClientIp(req),
    status: 'unread',
    reply: null,
    replied_at: null,
    created_at: new Date().toISOString()
  };
  data.messages.push(message);
  saveData();
  res.json({ id: message.id, message: '留言提交成功' });
});

// 获取留言列表
app.get('/api/messages', authenticate, requireRole('admin', 'superadmin'), (req, res) => {
  const messages = data.messages.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  res.json({ messages });
});

// 更新留言状态
app.put('/api/messages/:id', authenticate, requireRole('admin', 'superadmin'), (req, res) => {
  const message = data.messages.find(m => m.id === req.params.id);
  if (!message) {
    return res.status(404).json({ error: '留言不存在' });
  }

  message.status = req.body.status;
  message.reply = req.body.reply;
  message.replied_at = req.body.reply ? new Date().toISOString() : null;
  saveData();

  logAction(req.user.id, 'update_message', 'message', message.id, `更新留言状态: ${req.body.status}`, getClientIp(req));
  res.json({ message: '留言更新成功' });
});

// 删除留言
app.delete('/api/messages/:id', authenticate, requireRole('admin', 'superadmin'), (req, res) => {
  const index = data.messages.findIndex(m => m.id === req.params.id);
  if (index !== -1) {
    data.messages.splice(index, 1);
    saveData();
    logAction(req.user.id, 'delete_message', 'message', req.params.id, '删除留言', getClientIp(req));
  }
  res.json({ message: '留言删除成功' });
});

// ========== 访问统计 ==========

// 记录访问
app.post('/api/analytics/visit', (req, res) => {
  const { visitorId, page } = req.body;
  const today = new Date().toISOString().split('T')[0];

  data.visits.push({
    id: uuidv4(),
    visitor_id: visitorId || 'anonymous',
    page: page || 'home',
    ip: getClientIp(req),
    created_at: new Date().toISOString()
  });
  saveData();
  res.json({ success: true });
});

// 获取统计数据
app.get('/api/analytics/stats', authenticate, requireRole('admin', 'superadmin'), (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  
  // 计算统计数据
  const totalVisits = data.visits.length;
  const uniqueVisitors = new Set(data.visits.map(v => v.visitor_id)).size;
  const todayVisits = data.visits.filter(v => v.created_at.startsWith(today)).length;

  // 最近7天数据
  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split('T')[0];
    const displayDate = `${d.getMonth() + 1}/${d.getDate()}`;
    const dayVisits = data.visits.filter(v => v.created_at.startsWith(dateStr)).length;
    last7Days.push({ date: displayDate, visits: dayVisits });
  }

  res.json({
    totalVisits,
    uniqueVisitors,
    todayVisits,
    last7Days
  });
});

// ========== 操作日志 ==========

// 获取日志
app.get('/api/logs', authenticate, requireRole('superadmin'), (req, res) => {
  const logs = data.logs.map(log => ({
    ...log,
    user_name: data.users.find(u => u.id === log.user_id)?.name || '未知'
  }));
  res.json({ logs });
});

// 健康检查
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 启动
loadData();
initAccounts().then(() => {
  app.listen(PORT, () => {
    console.log(`服务器运行在端口 ${PORT}`);
  });
});

module.exports = app;
