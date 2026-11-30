export type MembershipObservation={id:number;alliance_id:string;alliance_name:string;observed_at:string};
export type MembershipReviewItem={fid:string;nickname:string|null;home_name:string|null;status:string;latest_observation:MembershipObservation|null;missing:{since:string;last_checked:string;snapshot_id:number}|null;reasons:string[]};
export type MembershipAction="change"|"temporary"|"correct"|"resume";
export type MembershipDecision={action:MembershipAction;revision:string;reason:string;confirmed:true;alliance_id?:string|null;effective_on?:string;interval_id?:number};
export type MembershipDetail=MembershipReviewItem&{home_alliance_id:string|null;manual_home:boolean;can_change:boolean;revision:string;history:{id:number;alliance_id:string|null;alliance_name:string|null;effective_observed_at:string;ended_observed_at:string|null;source_type:string}[];decisions:{id:string;classified_at:string;from_name:string|null;to_name:string|null;decision:{action?:string;reason?:string}}[]};
