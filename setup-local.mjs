import {existsSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
if(!existsSync('.env')&&!existsSync('backend/.env')){
 const password=randomBytes(24).toString('hex');
 writeFileSync('.env',`DB_PASSWORD=${password}\n`);
 writeFileSync('backend/.env',`DB_HOST=127.0.0.1\nDB_PORT=3307\nDB_USER=travelslot\nDB_PASSWORD=${password}\nDB_NAME=travelslot\nREDIS_URL=redis://127.0.0.1:6380\nJWT_SECRET=${randomBytes(48).toString('hex')}\nPORT=3118\nSOURCE_ENABLED=false\nSOURCE_HOSTS=api.ayoketamannasional.kehutanan.go.id\n`);
}else if(!existsSync('.env')||!existsSync('backend/.env'))throw Error('Missing paired .env file; restore configuration manually');
