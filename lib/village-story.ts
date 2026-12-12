export type VillageStory={
 progress:{total:number;completed:number};
 wall:{key:string;signature:string|null;message:string}[];
};
export type GuestNote={signature:string|null;message:string;public:boolean;approved:boolean};
export type GuestbookReview=GuestNote&{member:string};
