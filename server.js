const express = require('express');
const { Pool } = require('pg');
const cron = require('node-cron');
const cors = require('cors');
const path = require('path'); 

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 1. CONEXIÓN DB
const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false } 
});

// 2. CREAR TABLA Y USUARIO PRUEBA
pool.query(`
  CREATE TABLE IF NOT EXISTS usuarios (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    mt5_login BIGINT UNIQUE NOT NULL,
    limite_perdida_diaria DECIMAL(10,2) DEFAULT 100.00,
    perdida_acumulada_hoy DECIMAL(10,2) DEFAULT 0.00,
    esta_bloqueado BOOLEAN DEFAULT false,
    estado_suscripcion VARCHAR(20) DEFAULT 'activa',
    fecha_vencimiento DATE,
    created_at TIMESTAMP DEFAULT NOW()
  );
`).then(() => {
  console.log('✅ Tabla lista');
  return pool.query(`
    INSERT INTO usuarios (email, mt5_login, limite_perdida_diaria, fecha_vencimiento, estado_suscripcion)
    VALUES ('test@jcpro.com', 12345678, 100.00, '2027-12-31', 'activa')
    ON CONFLICT (mt5_login) DO NOTHING;
  `);
}).then(() => console.log('✅ Usuario prueba 12345678 listo')).catch(e => console.error('Error init:', e));

// 3. RUTA API (LA QUE FALLABA)
app.get('/api/ea-config/:mt5Login', async (req, res) => {
  console.log('🔍 Buscando usuario:', req.params.mt5Login);
  try {
    const result = await pool.query(
      'SELECT * FROM usuarios WHERE mt5_login = $1 AND estado_suscripcion = $2',
      [req.params.mt5Login, 'activa']
    );
    if (!result.rows.length) return res.status(404).json({ error: 'No encontrado' });
    
    const u = result.rows[0];
    res.json({
      mt5_login: u.mt5_login,
      limite: parseFloat(u.limite_perdida_diaria),
      perdida: parseFloat(u.perdida_acumulada_hoy),
      bloqueado: u.esta_bloqueado,
      dias_restantes: Math.ceil((new Date(u.fecha_vencimiento) - new Date()) / 86400000)
    });
  } catch (e) { 
    console.error(e);
    res.status(500).json({ error: e.message }); 
  }
});

// 4. INICIAR SERVIDOR
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 JC PRO corriendo en puerto ${PORT}`));
