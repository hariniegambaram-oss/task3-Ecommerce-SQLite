const express = require("express");
const path = require("path");
const fs = require("fs");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const initSqlJs = require("sql.js");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "development_only_change_this_secret";
const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "store.sqlite");

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use("/api/", rateLimit({ windowMs: 15 * 60 * 1000, limit: 300 }));

let db;
function saveDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, Buffer.from(db.export()));
}
function rows(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}
function one(sql, params = []) { return rows(sql, params)[0] || null; }
function run(sql, params = []) {
  db.run(sql, params);
  saveDb();
}
function tokenFor(user) {
  return jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET, { expiresIn: "7d" });
}
function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    if (!token) throw new Error("Missing token");
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Please log in to continue." });
  }
}
function admin(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ error: "Admin access required." });
  next();
}
function cleanProduct(p) {
  return {
    id: p.id, name: p.name, description: p.description, category: p.category,
    price: p.price, stock: p.stock, image: p.image
  };
}

async function start() {
  const SQL = await initSqlJs();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db = fs.existsSync(DB_FILE)
    ? new SQL.Database(new Uint8Array(fs.readFileSync(DB_FILE)))
    : new SQL.Database();

  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT,
    category TEXT, price REAL NOT NULL, stock INTEGER NOT NULL DEFAULT 0, image TEXT
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, items_json TEXT NOT NULL,
    total REAL NOT NULL, address TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Placed',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(user_id) REFERENCES users(id)
  )`);

  if (!one("SELECT id FROM products LIMIT 1")) {
    const seed = [
      ["Wireless Headphones","Comfortable wireless headphones with clear sound.","Electronics",1499,20,"https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600"],
      ["Smart Watch","Everyday smartwatch with activity tracking.","Electronics",2199,15,"https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600"],
      ["Backpack","Lightweight backpack for college and travel.","Accessories",899,25,"https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=600"],
      ["Desk Lamp","LED desk lamp for study and work.","Home",599,18,"https://images.unsplash.com/photo-150 ~~"]
    ];
    const safeSeed = seed.slice(0,3);
    safeSeed.forEach(p => db.run("INSERT INTO products(name,description,category,price,stock,image) VALUES(?,?,?,?,?,?)", p));
    db.run("INSERT INTO products(name,description,category,price,stock,image) VALUES(?,?,?,?,?,?)",
      ["Desk Lamp","LED desk lamp for study and work.","Home",599,18,"https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=600"]);
  }
  saveDb();

  app.get("/api/health", (req,res) => res.json({ status: "ok", database: "SQLite" }));
  app.get("/api/products", (req,res) => {
    const search = `%${(req.query.search || "").trim()}%`;
    const category = req.query.category || "All";
    const products = category === "All"
      ? rows("SELECT * FROM products WHERE name LIKE ? OR description LIKE ? ORDER BY id DESC", [search,search])
      : rows("SELECT * FROM products WHERE category = ? AND (name LIKE ? OR description LIKE ?) ORDER BY id DESC", [category,search,search]);
    res.json(products.map(cleanProduct));
  });
  app.post("/api/auth/register", async (req,res) => {
    try {
      const { name, email, password } = req.body;
      if (!name || !email || !password || password.length < 8)
        return res.status(400).json({ error: "Enter name, email and a password with at least 8 characters." });
      const hash = await bcrypt.hash(password, 10);
      run("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'user')", [name.trim(),email.trim().toLowerCase(),hash]);
      const user = one("SELECT id,name,email,role FROM users WHERE email=?", [email.trim().toLowerCase()]);
      res.status(201).json({ token: tokenFor(user), user });
    } catch (e) {
      res.status(400).json({ error: e.message.includes("UNIQUE") ? "Email already registered." : "Could not create account." });
    }
  });
  app.post("/api/auth/login", async (req,res) => {
    const email = (req.body.email || "").trim().toLowerCase();
    const user = one("SELECT * FROM users WHERE email=?", [email]);
    if (!user || !(await bcrypt.compare(req.body.password || "", user.password_hash)))
      return res.status(401).json({ error: "Invalid email or password." });
    const safeUser = { id:user.id, name:user.name, email:user.email, role:user.role };
    res.json({ token: tokenFor(safeUser), user: safeUser });
  });
  app.get("/api/auth/me", auth, (req,res) => {
    const user = one("SELECT id,name,email,role FROM users WHERE id=?", [req.user.id]);
    if (!user) return res.status(404).json({ error: "User not found." });
    res.json(user);
  });
  app.post("/api/orders", auth, (req,res) => {
    const { items, address } = req.body;
    if (!Array.isArray(items) || !items.length || !address?.trim())
      return res.status(400).json({ error: "Add products and a delivery address." });
    let total = 0;
    const finalItems = [];
    for (const item of items) {
      const p = one("SELECT * FROM products WHERE id=?", [Number(item.productId)]);
      const qty = Math.floor(Number(item.quantity));
      if (!p || !Number.isInteger(qty) || qty < 1 || p.stock < qty)
        return res.status(400).json({ error: "A product is unavailable or has insufficient stock." });
      total += p.price * qty;
      finalItems.push({ productId:p.id, name:p.name, price:p.price, quantity:qty });
    }
    db.run("BEGIN TRANSACTION");
    try {
      finalItems.forEach(i => db.run("UPDATE products SET stock=stock-? WHERE id=?", [i.quantity,i.productId]));
      db.run("INSERT INTO orders(user_id,items_json,total,address,status) VALUES(?,?,?,?, 'Placed')",
        [req.user.id,JSON.stringify(finalItems),total,address.trim()]);
      db.run("COMMIT"); saveDb();
      res.status(201).json({ message:"Order placed successfully.", orderId: one("SELECT last_insert_rowid() AS id").id });
    } catch(e) { db.run("ROLLBACK"); res.status(500).json({ error:"Could not place order." }); }
  });
  app.get("/api/orders", auth, (req,res) => {
    const list = req.user.role === "admin"
      ? rows("SELECT o.*,u.name AS customer FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC")
      : rows("SELECT * FROM orders WHERE user_id=? ORDER BY id DESC", [req.user.id]);
    res.json(list.map(o => ({ ...o, items:JSON.parse(o.items_json), items_json:undefined })));
  });
  app.patch("/api/orders/:id/status", auth, admin, (req,res) => {
    const allowed = ["Placed","Processing","Shipped","Delivered","Cancelled"];
    if (!allowed.includes(req.body.status)) return res.status(400).json({ error:"Invalid order status." });
    const found = one("SELECT id FROM orders WHERE id=?", [Number(req.params.id)]);
    if (!found) return res.status(404).json({ error:"Order not found." });
    run("UPDATE orders SET status=? WHERE id=?", [req.body.status,found.id]);
    res.json({ message:"Order status updated." });
  });
  app.post("/api/admin/products", auth, admin, (req,res) => {
    const {name,description,category,price,stock,image} = req.body;
    if (!name || !Number.isFinite(Number(price)) || Number(price)<=0 || Number(stock)<0)
      return res.status(400).json({ error:"Enter a name, valid price and stock." });
    run("INSERT INTO products(name,description,category,price,stock,image) VALUES(?,?,?,?,?,?)",
      [name,description||"",category||"General",Number(price),Number(stock),image||""]);
    res.status(201).json({ message:"Product added." });
  });
  app.delete("/api/admin/products/:id", auth, admin, (req,res) => {
    run("DELETE FROM products WHERE id=?", [Number(req.params.id)]);
    res.json({ message:"Product deleted." });
  });

  app.get("*", (req,res) => res.sendFile(path.join(__dirname,"public","index.html")));
  app.listen(PORT, () => console.log(`E-commerce app running at http://localhost:${PORT}`));
}
start().catch(err => { console.error(err); process.exit(1); });
