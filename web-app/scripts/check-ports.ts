import fs from 'fs';

function findPort(filePath: string) {
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf8');
    const match = content.match(/^\s*port\s*=\s*(\d+)/m);
    return match ? match[1] : 'not found';
  }
  return 'file not found';
}

console.log('Port for PG 13:', findPort('C:\\Program Files\\PostgreSQL\\13\\data\\postgresql.conf'));
console.log('Port for PG 18:', findPort('D:\\postgsql\\data\\postgresql.conf'));
