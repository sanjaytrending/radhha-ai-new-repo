module.exports = {
  apps: [
    {
      name: 'jjnexus-next-web',
      script: '.next/standalone/server.js',
      cwd: './',
      instances: 2,
      exec_mode: 'cluster',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
    },
    {
      name: 'jjnexus-socket-server',
      script: 'dist/index.js',
      cwd: '../websocket-server',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 4000,
      },
    }
  ],
};

