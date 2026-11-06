// Audit-authored probe: isolated child process, loopback only, no production provider calls.
import express from 'express';
import http from 'node:http';
import { authenticateToken } from '../../src/server/authMiddleware.ts';
const app = express();
app.get('/probe', authenticateToken, (_req,res)=>res.json({unexpected:true}));
app.use((error,_req,res,_next)=>res.status(400).json({caught:true}));
const server=app.listen(0,'127.0.0.1',()=>{
  const request=http.get({host:'127.0.0.1',port:server.address().port,path:'/probe',headers:{Cookie:'audit=%'}},response=>{
    console.log(JSON.stringify({responseStatus:response.statusCode}));response.resume();server.close();
  });
  request.on('error',()=>{});
});
setTimeout(()=>{console.log('PROBE_TIMEOUT');server.close();process.exitCode=2;},5000).unref();
