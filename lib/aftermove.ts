export type RSVP='pending'|'going'|'declined';

export type GoldenTicket={
 id:string;number:string;name:string;crew:string;reward:string;rsvp:RSVP;opened:boolean;used:boolean;
};
export type AftermovePassport={
 stars:number;threshold:number;remaining:number;referralCode:string;verifiedReferrals:number;
 bestStreak:number;streakTarget:number;streakStars:number;missions:number;missionTarget:number;milestoneStars:number;missionStars:number;remoteStars:number;referralStars:number;
 teasers:{at:number;text:string|null}[];
 suggestions:{id:string;designation:string;location:string;remote:boolean}[];
 ticket:GoldenTicket|null;
 event:{venue:string;startsAt:string;full:boolean}|null;
};
export type AftermoveMember={
 id:string;name:string;crew:string;phone:string|null;stars:number;eligible:boolean;verifiedContribution:boolean;
 referredBy:string|null;referralVerified:boolean;
 ticket:{id:string;number:string;rsvp:RSVP;via:'stars'|'manual';admittedAt:string|null}|null;
};
export type AftermoveSettings={
 threshold:number;mission_stars:number;contribution_stars:number;referral_stars:number;
 milestone_target:number;milestone_stars:number;streak_target:number;streak_stars:number;
 reward:string;capacity:number;budget_inr:number|null;venue:string|null;starts_at:string|null;published_at:string|null;
 teasers:{at:number;text:string}[];
};
export type AftermoveHQ={
 settings:AftermoveSettings;canConfigure:boolean;superAdminConfigured:boolean;moveComplete:boolean;announced:boolean;members:AftermoveMember[];
};
export const referralPattern=/^VLG-\d{4,12}$/i;
