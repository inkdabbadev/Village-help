'use client';

import {useState} from 'react';
import {Check, CircleDollarSign, DoorOpen, Gift, Megaphone, MessageCircle, Save, Shield, Star, Users} from 'lucide-react';
import type {AftermoveHQ,AftermoveMember,AftermoveSettings} from '@/lib/aftermove';
import {toIST,timeInput} from '@/lib/hq';
import {Scanner} from './scanner';

const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

export function AftermoveDesk({initial}:{initial:AftermoveHQ}){
 const [data,setData]=useState(initial);
 const [draft,setDraft]=useState(initial.settings);
 const [busy,setBusy]=useState(false);
 const [feedback,setFeedback]=useState('');
 const [contributionMember,setContributionMember]=useState('');
 const [contributionDate,setContributionDate]=useState(today());
 const [contributionLabel,setContributionLabel]=useState('');
 const [contributionRequest,setContributionRequest]=useState('');
 const [entryCode,setEntryCode]=useState('');

 function field<K extends keyof AftermoveSettings>(key:K,value:AftermoveSettings[K]){setDraft(current=>({...current,[key]:value}));}
 async function act(action:string,values:Record<string,unknown>={}){
  setBusy(true);setFeedback('');
  try{
   const response=await fetch('/api/hq/aftermove',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...values})});
   const result=await response.json() as AftermoveHQ&{error?:string};
   if(!response.ok)throw new Error(result.error||'That Aftermove change could not be saved.');
   setData(result);
   if(action==='settings')setDraft(result.settings);
   setFeedback(action==='admit'?'Golden ticket verified. Entry recorded.':action==='publish'?'The Aftermove announcement is live.':action==='invite'?'Manual invitation issued.':action==='contribution'?'Verified contribution stars added.':action==='verify_referral'?'Referral verified and credited.':action==='rsvp'?'RSVP updated.':action==='settings'?'Aftermove settings saved.':'Aftermove updated.');
   return true;
  }catch(error){setFeedback((error as Error).message||'That Aftermove change could not be saved.');return false;}
  finally{setBusy(false);}
 }
 function configure(){void act('settings',{
  threshold:draft.threshold,missionStars:draft.mission_stars,contributionStars:draft.contribution_stars,referralStars:draft.referral_stars,
  milestoneTarget:draft.milestone_target,milestoneStars:draft.milestone_stars,streakTarget:draft.streak_target,streakStars:draft.streak_stars,
  reward:draft.reward,capacity:draft.capacity,budget:draft.budget_inr,venue:draft.venue??'',startsAt:draft.starts_at,
  teasers:draft.teasers
 });}
 function changeTeaser(index:number,key:'at'|'text',value:string){
  const teasers=[...draft.teasers];teasers[index]={...teasers[index],[key]:key==='at'?Number(value):value};field('teasers',teasers);
 }
 const eligible=data.members.filter(member=>member.eligible).length;
 const issued=data.members.filter(member=>member.ticket).length;
 const attending=data.members.filter(member=>member.ticket?.rsvp==='going').length;
 const invitationText=(member:AftermoveMember)=>{
  const published=data.announced&&data.settings.published_at;
  const details=published&&data.settings.starts_at?' Meet at '+data.settings.venue+' on '+new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(data.settings.starts_at))+' IST.':' Date and venue are still classified.';
  return 'You’re on the list for THE AFTERMOVE, '+member.name+' ('+member.crew+').'+details+' Open your private Village Passport for your golden ticket and RSVP.';
 };

 return <div className="aftermove-desk">
  <header className="aftermove-desk-hero">
   <p className="eyebrow"><Shield size={16}/> Private Moving HQ · Aftermove</p>
   <h2>The guest list</h2>
   <p>The moving operation must be complete before the event can be announced. Until then, date and venue stay classified.</p>
   <p className={'aftermove-status '+(data.moveComplete?'is-ready':'')}>{data.moveComplete?<Check size={17}/>:<DoorOpen size={17}/>} {data.moveComplete?'Moving operation complete':'Event remains locked · moving operation in progress'}</p>
   <button className="button outline" disabled={busy} onClick={()=>void act('read')}>Refresh guest list</button>
  </header>
  {feedback&&<p className="callout" role="status">{feedback}</p>}
  {!data.superAdminConfigured&&<section className="aftermove-admin-card aftermove-bootstrap">
   <p className="eyebrow"><Shield size={15}/> First-run setup</p>
   <h3>Designate Bhuvi as super admin</h3>
   <p className="aftermove-fine">For security, a Moving HQ admin cannot promote themselves. Add Bhuvi’s authenticated user UUID to <code>vh_aftermove_super_admins</code> in Supabase, then reload this desk.</p>
  </section>}
  <div className="aftermove-metrics">
   <div><Users size={19}/><strong>{eligible}</strong><span>Eligible at current threshold</span></div>
   <div><Gift size={19}/><strong>{issued}</strong><span>Tickets issued</span></div>
   <div><Star size={19}/><strong>{attending} / {data.settings.capacity||'—'}</strong><span>RSVP yes / capacity</span></div>
   <div><CircleDollarSign size={19}/><strong>{data.settings.budget_inr===null?'Not set':'₹'+data.settings.budget_inr.toLocaleString('en-IN')}</strong><span>Party budget</span></div>
  </div>

  <section className="aftermove-admin-card">
   <div className="aftermove-card-heading"><div><p className="eyebrow"><Star size={15}/> Super admin</p><h3>Reward rules & party plan</h3></div>{!data.canConfigure&&<span className="aftermove-locked-label">Configuration locked</span>}</div>
   {!data.canConfigure&&<p className="aftermove-fine">Only Bhuvi’s designated Aftermove super-admin account can change rewards, thresholds, or announcement details.</p>}
   <fieldset disabled={!data.canConfigure||busy} className="aftermove-settings-form">
    <div className="aftermove-form-grid">
     <label>Golden ticket threshold <span>verified stars</span><input type="number" min="1" max="1000" value={draft.threshold} onChange={e=>field('threshold',Number(e.target.value))}/></label>
     <label>Stars per completed mission<input type="number" min="1" max="100" value={draft.mission_stars} onChange={e=>field('mission_stars',Number(e.target.value))}/></label>
     <label>Stars per verified contribution<input type="number" min="1" max="100" value={draft.contribution_stars} onChange={e=>field('contribution_stars',Number(e.target.value))}/></label>
     <label>Stars per verified referral<input type="number" min="1" max="100" value={draft.referral_stars} onChange={e=>field('referral_stars',Number(e.target.value))}/></label>
     <label>Mission milestone <span>missions</span><input type="number" min="1" max="100" value={draft.milestone_target} onChange={e=>field('milestone_target',Number(e.target.value))}/></label>
     <label>Milestone bonus <span>stars</span><input type="number" min="1" max="100" value={draft.milestone_stars} onChange={e=>field('milestone_stars',Number(e.target.value))}/></label>
     <label>Contribution streak target <span>days, no reset</span><input type="number" min="2" max="365" value={draft.streak_target} onChange={e=>field('streak_target',Number(e.target.value))}/></label>
     <label>Streak bonus <span>stars</span><input type="number" min="1" max="100" value={draft.streak_stars} onChange={e=>field('streak_stars',Number(e.target.value))}/></label>
     <label>Ticket reward name<input maxLength={90} value={draft.reward} onChange={e=>field('reward',e.target.value)}/></label>
     <label>Guest capacity <span>0 disables RSVP</span><input type="number" min="0" max="10000" value={draft.capacity} onChange={e=>field('capacity',Number(e.target.value))}/></label>
     <label>Party budget <span>INR · optional</span><input type="number" min="0" max="100000000" value={draft.budget_inr??''} onChange={e=>field('budget_inr',e.target.value===''?null:Number(e.target.value))}/></label>
     <label>Venue <span>classified until publish</span><input maxLength={300} value={draft.venue??''} onChange={e=>field('venue',e.target.value)}/></label>
     <label>Date & time <span>IST · classified until publish</span><input type="datetime-local" value={timeInput(draft.starts_at)} onChange={e=>field('starts_at',toIST(e.target.value))}/></label>
    </div>
    <div className="aftermove-teaser-editor"><p className="eyebrow">Hidden teaser drops · reveal at star milestones</p>{draft.teasers.map((teaser,index)=><div className="aftermove-teaser-row" key={index}><label>At stars<input type="number" min="1" max="1000" value={teaser.at} onChange={e=>changeTeaser(index,'at',e.target.value)}/></label><label>Teaser text<input maxLength={300} value={teaser.text} onChange={e=>changeTeaser(index,'text',e.target.value)}/></label><button className="plain-link" type="button" onClick={()=>field('teasers',draft.teasers.filter((_,i)=>i!==index))}>Remove</button></div>)}
     {draft.teasers.length<10&&<button className="button outline" type="button" onClick={()=>field('teasers',[...draft.teasers,{at:5,text:''}])}>Add a teaser drop</button>}
    </div>
    <button className="button gold-button" type="button" disabled={!data.canConfigure||busy} onClick={configure}><Save size={17}/> Save secret-level settings</button>
   </fieldset>
   <div className="aftermove-publish">
    {data.announced?<><p className="aftermove-published"><Megaphone size={18}/> Announcement is live. The published date and venue are visible to ticket holders.</p>{data.canConfigure&&<button className="button outline" disabled={busy} onClick={()=>{void act('unpublish');}}>Lock details again</button>}</>:
     <><p className="aftermove-fine">Save your confirmed date and venue before publishing to ticket holders.</p><button className="button gold-button" disabled={busy||!data.canConfigure||!data.moveComplete||!data.settings.venue||!data.settings.starts_at||data.settings.capacity<1||draft.venue!==data.settings.venue||draft.starts_at!==data.settings.starts_at||draft.capacity!==data.settings.capacity} onClick={()=>{void act('publish');}}><Megaphone size={17}/> Publish date & venue</button></>}
   </div>
  </section>

  <section className="aftermove-admin-card">
   <div className="aftermove-card-heading"><div><p className="eyebrow"><Users size={15}/> Crew roster</p><h3>Eligible participants & tickets</h3></div><span className="aftermove-count">{data.members.length} crew</span></div>
   <p className="aftermove-fine">Stars are never removed. Manual invitations grant a permanent ticket without changing a participant’s star balance.</p>
   <div className="aftermove-member-list">{data.members.map(member=><article className="aftermove-member" key={member.id}>
    <div className="aftermove-member-main"><div><p className="eyebrow">{member.crew} · {member.stars} stars{member.eligible?' · Eligible':''}</p><h4>{member.name}</h4></div><span className={'aftermove-ticket-state '+(member.ticket?'is-issued':'')}>{member.ticket?member.ticket.number:'Locked'}</span></div>
    {member.referredBy&&<p className="aftermove-member-note">Referred by {member.referredBy}{member.referralVerified?' · verified':' · awaiting verification'}</p>}
    {member.ticket&&<div className="aftermove-member-actions"><span className="aftermove-rsvp-tag">RSVP · {member.ticket.rsvp}</span>{member.ticket.admittedAt&&<span className="aftermove-rsvp-tag">Entered</span>}
     {data.announced&&<><button className="plain-link" disabled={busy||member.ticket.rsvp==='going'} onClick={()=>{void act('rsvp',{ticket:member.ticket!.id,value:'going'});}}>Mark going</button><button className="plain-link" disabled={busy||member.ticket.rsvp==='declined'} onClick={()=>{void act('rsvp',{ticket:member.ticket!.id,value:'declined'});}}>Mark declined</button></>}
     {member.phone&&<a className="plain-link" target="_blank" rel="noreferrer" href={'https://wa.me/'+member.phone.replace(/\D/g,'')+'?text='+encodeURIComponent(invitationText(member))}><MessageCircle size={15}/> WhatsApp invite</a>}
    </div>}
    <div className="aftermove-member-actions">
     {!member.ticket&&<button className="button outline" disabled={busy||!data.canConfigure} onClick={()=>{void act('invite',{member:member.id});}}><Gift size={16}/> Issue manual invitation</button>}
     {member.referredBy&&!member.referralVerified&&member.verifiedContribution&&<button className="button outline" disabled={busy} onClick={()=>{void act('verify_referral',{member:member.id});}}><Check size={16}/> Verify referral</button>}
     <button className="plain-link" disabled={busy} onClick={()=>{setContributionMember(contributionMember===member.id?'':member.id);setContributionLabel('');setContributionRequest(crypto.randomUUID());}}>Log contribution</button>
    </div>
    {contributionMember===member.id&&<form className="aftermove-contribution" onSubmit={e=>{e.preventDefault();if(busy||!contributionLabel.trim())return;void act('contribution',{member:member.id,date:contributionDate,label:contributionLabel.trim(),request:contributionRequest}).then(saved=>{if(saved)setContributionMember('');});}}>
     <p className="aftermove-fine">Record a real, verified remote or non-physical contribution. It earns the configured contribution stars.</p>
     <label>Contribution date <input type="date" max={today()} value={contributionDate} onChange={e=>setContributionDate(e.target.value)}/></label>
     <label>What they contributed <input required maxLength={100} value={contributionLabel} onChange={e=>setContributionLabel(e.target.value)} placeholder="e.g. coordinated pickup remotely"/></label>
     <button className="button gold-button" disabled={busy||!contributionLabel.trim()}><Star size={16}/> Verify contribution</button>
    </form>}
   </article>)}</div>
  </section>

  <section className="aftermove-admin-card aftermove-entry">
   <div className="aftermove-card-heading"><div><p className="eyebrow"><DoorOpen size={15}/> Door staff</p><h3>Verify golden tickets</h3></div></div>
   <p className="aftermove-fine">Scan the ticket QR. Each signature is validated server-side; checked-in tickets cannot be reused.</p>
   {data.announced?<><Scanner label="Scan a golden ticket" cameraError="Camera unavailable. Paste the ticket’s QR code below." onRead={code=>{if(!busy)void act('admit',{code});}}/>
    <form className="aftermove-entry-form" onSubmit={e=>{e.preventDefault();if(!busy&&entryCode.trim())void act('admit',{code:entryCode}).then(saved=>{if(saved)setEntryCode('');});}}>
     <label>Ticket QR code<input value={entryCode} maxLength={160} onChange={e=>setEntryCode(e.target.value)}/></label>
     <button className="button outline" disabled={busy||!entryCode.trim()}>Verify code</button>
    </form></>:<p className="aftermove-locked-label">Entry verification is locked until the event is announced.</p>}
  </section>
 </div>;
}
