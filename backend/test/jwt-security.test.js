import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
test('JWT accepts existing HS256 sessions and rejects invalid, expired or unsigned tokens',async()=>{
  const app=Fastify();
  await app.register(jwt,{secret:'test-only-long-secret-12345678901234567890',sign:{algorithm:'HS256'},verify:{algorithms:['HS256']}});
  app.get('/',async req=>{await req.jwtVerify();return req.user});
  const token=app.jwt.sign({id:1,v:2},{expiresIn:'8h'});
  const expired=app.jwt.sign({id:1,v:2,exp:1});
  const unsigned=[Buffer.from(JSON.stringify({alg:'none',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({id:1,v:2})).toString('base64url'),''].join('.');
  try{
    const get=token=>app.inject({url:'/',headers:{authorization:'Bearer '+token}});
    assert.equal((await get(token)).json().id,1);
    for(const bad of [expired,unsigned,token.slice(0,-5)+'abcde'])assert.equal((await get(bad)).statusCode,401);
  }finally{await app.close()}
});
