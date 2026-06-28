const http = require('http');

async function testLogin() {
  // Step 1: Get CSRF token
  const getOptions = {
    hostname: 'localhost',
    port: 3000,
    path: '/api/auth/csrf',
    method: 'GET'
  };

  const csrfData = await new Promise((resolve, reject) => {
    const req = http.request(getOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          body: JSON.parse(data),
          cookie: res.headers['set-cookie']
        });
      });
    });
    req.on('error', reject);
    req.end();
  });

  console.log("CSRF Token Data:", csrfData);

  const cleanCsrfCookie = (csrfData.cookie || []).map(c => c.split(';')[0]).filter(Boolean).join('; ');
  console.log("Clean CSRF Cookie:", cleanCsrfCookie);

  // Step 2: POST login credentials
  const payload = new URLSearchParams({
    email: 'ua164@alpha.com',
    password: 'TestP@ss164!',
    csrfToken: csrfData.body.csrfToken,
    json: 'true'
  }).toString();

  const postOptions = {
    hostname: 'localhost',
    port: 3000,
    path: '/api/auth/callback/credentials',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': cleanCsrfCookie,
      'Content-Length': Buffer.byteLength(payload)
    }
  };

  const loginResult = await new Promise((resolve, reject) => {
    const req = http.request(postOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data
        });
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });

  console.log("Login HTTP Status Code:", loginResult.statusCode);
  console.log("Login Headers:", loginResult.headers);
  console.log("Login Body:", loginResult.body);
}

testLogin().catch(console.error);
