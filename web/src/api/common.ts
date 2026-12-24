// Types that several features share.

export type Role = 'owner' | 'editor' | 'commenter' | 'viewer';

export type ShareRole = Exclude<Role, 'owner'>;

/** The contract does not fix a time format; both ISO strings and epoch milliseconds parse with `new Date()`. */
export type Timestamp = string | number;
