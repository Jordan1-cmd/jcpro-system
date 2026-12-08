const express = require('express');
const { Pool } = require('pg');
const cron = require('node-cron');
const cors = require('cors');
const path = require('path'); 

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// CONEXIÓN A BASE DE DATOS RENDER
const pool = new Pool({ 
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false } 
});

// CREAR TABLA AUTOMÁTICAMENTE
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
`).catch(err => console.error('Error DB:', err));

// ---------------------------------------------------------
// NUEVO: CREAR USUARIO DE PRUEBA AUTOMÁTICAMENTE AL INICIAR
// ---------------------------------------------------------
setTimeout(() => {
  pool.query(`
    INSERT INTO usuarios (email, mt5_login, limite_perdida_diaria, fecha_vencimiento, estado_suscripcion)
    VALUES ('jordan@jcpro.com', 12345678, 100.00, '2027-12-31', 'activa')
    ON CONFLICT (mt5_login) DO NOTHING;
  `).then(() => {
    console.log('✅ Usuario de prueba (12345678) verificado/creado');
  }).catch(err => console.error('Error creando usuario prueba:', err));
}, 2000); // Espera 2 segundos para asegurar que la tabla ya existe
// ---------------------------------------------------------

// API PARA EL EA DE MT5
app.get('/api/ea-config/:mt5Login', async (req, res) => {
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
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ACTUALIZAR PÉRDIDA DESDE EL EA
app.post('/api/update-loss', async (req, res) => {
  try {
    const { mt5_login, nueva_perdida } = req.body;
    const r = await pool.query(
      `UPDATE usuarios SET perdida_acumulada_hoy = $1, 
       esta_bloqueado = CASE WHEN $1 >= limite_perdida_diaria THEN true ELSE false END
       WHERE mt5_login = $2 RETURNING *`,
      [nueva_perdida, mt5_login]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'No encontrado' });
    res.json({ bloqueado: r.rows[0].esta_bloqueado });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ADMIN: EDITAR LÍMITE (SOLO SÁBADOS)
app.post('/admin/update-limit', async (req, res) => {
  if (new Date().getDay() !== 6) { 
    return res.status(403).json({ error: '⛔ Solo editable los sábados' });
  }
  try {
    const { userId, nuevoLimite } = req.body;
    const r = await pool.query(
      'UPDATE usuarios SET limite_perdida_diaria = $1 WHERE id = $2 RETURNING *',
      [nuevoLimite, userId]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'No encontrado' });
    res.json({ mensaje: '✅ Actualizado', usuario: r.rows[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CRON JOB: RESET DIARIO A 00:00 UTC
cron.schedule('0 0 * * *', async () => {
  console.log('🕛 Reset diario...');
  await pool.query(`UPDATE usuarios SET perdida_acumulada_hoy = 0, esta_bloqueado = false WHERE estado_suscripcion = 'activa'`);
  console.log('✅ Reset completado');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 JC PRO corriendo en puerto ${PORT}`));
