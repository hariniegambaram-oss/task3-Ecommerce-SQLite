require("dotenv").config();
const fs = require("fs");
const path = require("path");
const initSqlJs = require("sql.js");
const bcrypt = require("bcryptjs");
(async () => {
  const SQL = await initSqlJs();
  const dir = path.join(__dirname,"data");
  fs.mkdirSync(dir,{recursive:true});
  const file = path.join(dir,"store.sqlite");
  const db = fs.existsSync(file) ? new SQL.Database(new Uint8Array(fs.readFileSync(file))) : new SQL.Database();
  db.run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'user')`);
  const email = process.env.ADMIN_EMAIL || "admin@example.com";
  const name = process.env.ADMIN_NAME || "Store Admin";
  const password = process.env.ADMIN_PASSWORD || "ChangeThisAdminPassword123!";
  const stmt = db.prepare("SELECT id FROM users WHERE email=?"); stmt.bind([email]);
  const exists = stmt.step(); stmt.free();
  if (!exists) {
    const hash = await bcrypt.hash(password,10);
    db.run("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'admin')",[name,email,hash]);
  }
  fs.writeFileSync(file,Buffer.from(db.export()));
  console.log("Admin account ready. Change the default password before using this app.");
})();