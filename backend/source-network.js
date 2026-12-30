import {lookup} from 'node:dns';
import {BlockList,isIP} from 'node:net';
import {Agent} from 'undici';
const bad4=new BlockList();
for(const [address,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])bad4.addSubnet(address,bits,'ipv4');
const global6=new BlockList();global6.addSubnet('2000::',3,'ipv6');
const bad6=new BlockList();for(const [address,bits] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]])bad6.addSubnet(address,bits,'ipv6');
export function isPublicAddress(address){
 const type=isIP(address);
 return type===4?!bad4.check(address,'ipv4'):type===6&&global6.check(address,'ipv6')&&!bad6.check(address,'ipv6');
}
export function publicLookup(host,options,callback){
 lookup(host,{all:true,family:options?.family||0,verbatim:true},(err,addresses)=>{
  if(err)return callback(err);
  if(!addresses.length||addresses.some(a=>!isPublicAddress(a.address)))return callback(new Error('Alamat jaringan sumber tidak diizinkan'));
  if(options?.all)return callback(null,addresses);
  return callback(null,addresses[0].address,addresses[0].family);
 });
}
// Validate the actual resolution used by the HTTPS connection, not a separate DNS pre-check.
export const sourceDispatcher=new Agent({connect:{lookup:publicLookup},connections:2});
export const isDomain=host=>!!host&&!isIP(host.replace(/^\[|\]$/g,''))&&host.includes('.')&&!host.endsWith('.');
