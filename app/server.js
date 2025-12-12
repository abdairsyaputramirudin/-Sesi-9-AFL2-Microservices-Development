// Import library yang dibutuhkan
const express = require("express");
const session = require("express-session");
const path = require("path");
const bodyParser = require("body-parser");
const mysql = require("mysql2/promise");

const app = express();
const PORT = process.env.PORT || 3000;

// Aplikasi ada di belakang Nginx (reverse proxy)
app.set("trust proxy", 1);

// Middleware parsing form HTML (x-www-form-urlencoded)
app.use(bodyParser.urlencoded({ extended: false }));

// Middleware session untuk menyimpan data login di server
app.use(
  session({
    secret: "secret-key-tugas-kuliah", // kunci enkripsi session
    resave: false,
    saveUninitialized: false,
  })
);

// Serve file HTML statis dari folder "views"
app.use(express.static(path.join(__dirname, "views")));

// Konfigurasi koneksi database (ambil dari environment, ada default-nya)
const dbConfig = {
  host: process.env.DB_HOST || "db",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "rootpassword",
  database: process.env.DB_NAME || "microservice_db",
};

let pool; // connection pool MySQL

// Inisialisasi koneksi DB dan buat tabel users jika belum ada
async function initDb() {
  pool = await mysql.createPool({
    ...dbConfig,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(255) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL
    )
  `);

  console.log("Database & tabel users siap");
}

// Middleware untuk proteksi route yang butuh login
function requireAuth(req, res, next) {
  if (!req.session.user) {
    return res.redirect("/login");
  }
  next();
}

// ===== ROUTES =====

// Redirect root ke halaman login
app.get("/", (req, res) => {
  res.redirect("/login");
});

// Tampilkan halaman login
app.get("/login", (req, res) => {
  res.sendFile(path.join(__dirname, "views", "login.html"));
});

// Tampilkan halaman register
app.get("/register", (req, res) => {
  res.sendFile(path.join(__dirname, "views", "register.html"));
});

// Proses form register
app.post("/register", async (req, res) => {
  const { username, password, confirmPassword } = req.body;

  // Validasi sederhana
  if (!username || !password || password !== confirmPassword) {
    return res.send(
      'Register gagal: password tidak cocok atau data kurang. <br><a href="/register">Kembali</a>'
    );
  }

  try {
    // Simpan user baru ke database
    await pool.query("INSERT INTO users (username, password) VALUES (?, ?)", [
      username,
      password,
    ]);

    res.send(
      'Register berhasil. <br><a href="/login">Silakan login di sini</a>'
    );
  } catch (err) {
    console.error(err);
    res.send(
      'Register gagal (mungkin username sudah dipakai). <br><a href="/register">Coba lagi</a>'
    );
  }
});

// Proses form login
app.post("/login", async (req, res) => {
  const { username, password } = req.body;

  try {
    // Cari user di database
    const [rows] = await pool.query(
      "SELECT * FROM users WHERE username = ? AND password = ?",
      [username, password]
    );

    if (rows.length === 1) {
      // Simpan info user di session
      req.session.user = {
        id: rows[0].id,
        username: rows[0].username,
      };

      return res.redirect("/dashboard");
    }

    // Jika user tidak ditemukan
    res.send('Login gagal. <br><a href="/login">Coba lagi</a>');
  } catch (err) {
    console.error(err);
    res.send("Terjadi error saat login.");
  }
});

// Halaman dashboard (hanya untuk user yang sudah login)
app.get("/dashboard", requireAuth, (req, res) => {
  const username = req.session.user.username;

  // HTML sederhana tanpa CSS eksternal, tapi rapi dan jelas
  res.send(`
    <!DOCTYPE html>
    <html lang="id">
      <head>
        <meta charset="UTF-8" />
        <title>Dashboard</title>
      </head>
      <body>
        <h1>Dashboard</h1>

        <section>
          <p style="font-size: 18px; margin-bottom: 8px;">
            ✅ Anda berhasil login sebagai <strong>${username}</strong>
          </p>
          <p>
            Ini adalah halaman dashboard.
          </p>
        </section>

        <hr />

        <section>
          <h2>Menu</h2>
          <ul>
            <li><a href="/logout">Logout</a></li>
            <li><a href="/login">Kembali ke halaman login</a></li>
            <li><a href="/register">Buat akun baru</a></li>
          </ul>
        </section>
      </body>
    </html>
  `);
});

// Logout: hapus session lalu kembali ke login
app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/login");
  });
});

// Jalankan server setelah DB siap
initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Web service jalan di port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Gagal init DB:", err);
    process.exit(1);
  });
