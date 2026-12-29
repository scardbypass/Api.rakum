import {rows,db} from './db.js';import argon2 from 'argon2';
const [email]=process.argv.slice(2);const password=process.env.ADMIN_PASSWORD;if(!email||!password||password.length<12)throw Error('Set ADMIN_PASSWORD (min 12) and pass email');await rows('INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,?)',['Administrator',email,await argon2.hash(password),'admin']);await db.end();
