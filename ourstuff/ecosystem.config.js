// PM2 config for our-stuff.ca (the social app). Secrets live in ourstuff/.env on the
// server (OURSTUFF_GOOGLE_CLIENT_ID/SECRET, OURSTUFF_SESSION_SECRET) — never in git.
//   pm2 start ourstuff/ecosystem.config.js     (from ~/mcengine)
module.exports = {
  apps: [{
    name: 'ourstuff',
    script: 'ourstuff/server.js',
    cwd: __dirname + '/..',
    instances: 1,            // live updates fan out from in-process memory: keep to one instance
    autorestart: true,
    max_memory_restart: '300M',
    env: {
      NODE_ENV: 'production',
      PORT: 3001,
      OURSTUFF_BASE_URL: 'https://our-stuff.ca',
      MCENGINE_URL: 'https://magiccatengine.com',
    },
    error_file: 'logs/ourstuff-error.log',
    out_file: 'logs/ourstuff-out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss',
  }],
};
