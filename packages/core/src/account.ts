/**
 * The account behind the encrypted backup, and nothing else: recording, Days and Ask never need
 * one. Sign-in is with Apple, Google or a six digit email code (`sign-in-code.ts`). Every method
 * rejects with a `ServiceProblem`.
 */

export type SignInMethod = "apple" | "google" | "email";

export type Session = {
    accountId: string;
    email: string;
    method: SignInMethod;
    /** Opaque to the app; a real service sends it as a bearer token. */
    token: string;
    createdAt: number;
};

export type CodeRequest = {
    email: string;
    /** When the code stops working, in milliseconds since 1970. */
    expiresAt: number;
    /** The earliest time another code can be sent. */
    resendAt: number;
};

export interface AccountService {
    /** The ways in this build can offer. Apple and Google are left out until they're configured. */
    methods: readonly SignInMethod[];
    signInWithApple(): Promise<Session>;
    signInWithGoogle(): Promise<Session>;
    /** Sends a code to `email`, creating the account on first use. */
    requestCode(email: string): Promise<CodeRequest>;
    verifyCode(email: string, code: string): Promise<Session>;
    /** The session kept on the phone, or null when signed out. Never touches the network. */
    session(): Session | null;
    /** Ends the session on this phone. The journal on the phone is untouched. */
    signOut(): Promise<void>;
    /** Deletes the account and everything stored with it on the server, then signs out. */
    deleteAccount(): Promise<void>;
    onChange(listener: (session: Session | null) => void): () => void;
}
