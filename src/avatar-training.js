import crypto from 'node:crypto';
import { allowance } from './plans.js';

export function mountAvatarTraining(app,env,data,save,requireUser) {
  data.customGenerations ||= [];
  const endpoint='https://api.simli.ai/faces/trinity';
  const headers={'x-simli-api-key':env.SIMLI_API_KEY};
  const own=(req)=>data.customGenerations.filter(g=>g.tenant===req.tenant.id&&g.agent===req.workspace.id);
  app.get('/api/workspace/custom-avatar',requireUser,(req,res)=>{
    res.json({available:Boolean(env.SIMLI_API_KEY),limit:allowance(req.tenant,data.usage).customAvatars,faceReady:Boolean(req.workspace.customFaceId),generations:own(req).map(({id,status,date})=>({id,status,date}))});
  });
  app.post('/api/workspace/custom-avatar',requireUser,async(req,res)=>{
    if(!env.SIMLI_API_KEY)return res.status(503).json({error:'Custom avatar provider is awaiting configuration.'});
    const quota=allowance(req.tenant,data.usage);
    const count=data.customGenerations.filter(g=>g.tenant===req.tenant.id&&g.period===quota.period&&g.status!=='failed').length;
    if(!quota.active||count>=quota.customAvatars)return res.status(403).json({error:'Custom avatar generation allowance exhausted.'});
    if(own(req).some(g=>['pending','processing','submitting'].includes(g.status)))return res.status(409).json({error:'An avatar generation is in progress.'});
    const raw=String(req.body.image||''),type=String(req.body.mime||'');
    if(!['image/jpeg','image/png','image/webp'].includes(type)||raw.length>1_500_000||!raw.match(/^[A-Za-z0-9+/]+={0,2}$/))return res.status(400).json({error:'Choose a JPG, PNG or WebP image up to 1 MB.'});
    const bytes=Buffer.from(raw,'base64');
    if(bytes.length<1000||bytes.length>1_000_000)return res.status(400).json({error:'Invalid portrait image.'});
    const generation={id:crypto.randomUUID(),tenant:req.tenant.id,agent:req.workspace.id,period:quota.period,status:'submitting',date:new Date().toISOString()};
    data.customGenerations.push(generation);save();
    try{
      const form=new FormData();form.append('image',new Blob([bytes],{type}), 'portrait.'+(type==='image/png'?'png':type==='image/webp'?'webp':'jpg'));
      const response=await fetch(endpoint+'?face_name='+encodeURIComponent(req.workspace.name+'-'+generation.id),{method:'POST',headers,body:form,signal:AbortSignal.timeout(90000)});
      const result=await response.json();
      if(!response.ok||!result.face_id){generation.status='failed';save();return res.status(502).json({error:response.status===403?'The avatar provider has no generation allowance. Contact your account administrator.':'Avatar generation request was rejected.'});}
      generation.faceId=result.face_id;generation.status='pending';save();res.json({id:generation.id,status:generation.status});
    }catch{generation.status='submission_unknown';save();res.status(502).json({error:'Generation submission could not be confirmed. Contact support before retrying.'});}
  });
  app.post('/api/workspace/custom-avatar/:id/refresh',requireUser,async(req,res)=>{
    const g=own(req).find(g=>g.id===req.params.id);
    if(!g?.faceId)return res.status(404).json({error:'Avatar generation unavailable.'});
    try{
      const response=await fetch(endpoint+'/generation_status?face_id='+encodeURIComponent(g.faceId),{headers,signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error('Status check failed');
      const result=await response.json();g.status=result.status;
      if(g.status==='completed')req.workspace.customFaceId=g.faceId;
      save();res.json({id:g.id,status:g.status,faceReady:Boolean(req.workspace.customFaceId)});
    }catch{res.status(502).json({error:'Could not refresh avatar generation.'});}
  });
}
