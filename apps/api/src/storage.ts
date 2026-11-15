import {
    DeleteObjectCommand,
    DeleteObjectsCommand,
    GetObjectCommand,
    HeadBucketCommand,
    HeadObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
    S3Client,
    S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Sealed backup files: Cloudflare R2 in production, RustFS from docker compose locally. */

export const bucket = process.env.S3_BUCKET ?? "oncesaid";

function s3Client(endpoint: string): S3Client {
    return new S3Client({
        endpoint,
        region: process.env.S3_REGION ?? "auto",
        forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? "true") === "true",
        credentials: {
            accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "oncesaid",
            secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "oncesaid-local",
        },
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
    });
}

const endpoint = process.env.S3_ENDPOINT ?? "http://localhost:8165";

/** The API's own client, which reaches storage at S3_ENDPOINT. */
export const s3 = s3Client(endpoint);

/**
 * Signs the URLs phones use. With S3_PUBLIC_ENDPOINT set (a LAN address in development, so a
 * phone can reach local storage), signed URLs point there; otherwise at S3_ENDPOINT.
 */
const signer = process.env.S3_PUBLIC_ENDPOINT ? s3Client(process.env.S3_PUBLIC_ENDPOINT) : s3;

/** Seconds a signed URL stays valid. */
export const URL_SECONDS = 15 * 60;

export type Part = "record" | "audio";

export const keys = {
    account: (accountId: string) => `backups/${accountId}/`,
    part: (accountId: string, entryId: string, part: Part) =>
        `backups/${accountId}/${entryId}/${part}`,
};

export const SEALED_TYPE = "application/octet-stream";

/**
 * A signed PUT for exactly `size` bytes. The length and type are part of the signature, so a
 * phone can't store more than it said; the size is checked again when the upload is confirmed.
 */
export function uploadUrl(key: string, size: number): Promise<string> {
    return getSignedUrl(
        signer,
        new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            ContentType: SEALED_TYPE,
            ContentLength: size,
        }),
        { expiresIn: URL_SECONDS, signableHeaders: new Set(["content-type", "content-length"]) },
    );
}

export function downloadUrl(key: string): Promise<string> {
    return getSignedUrl(signer, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: URL_SECONDS,
    });
}

export async function put(key: string, data: Uint8Array): Promise<void> {
    await s3.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: data, ContentType: SEALED_TYPE }),
    );
}

export async function get(key: string): Promise<Uint8Array> {
    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!res.Body) throw new Error(`Empty object ${key}`);
    return res.Body.transformToByteArray();
}

/** The object's size in bytes, or null when there is no such object. */
export async function objectSize(key: string): Promise<number | null> {
    try {
        const res = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return res.ContentLength ?? 0;
    } catch (error) {
        if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) {
            return null;
        }
        throw error;
    }
}

export async function remove(key: string): Promise<void> {
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

async function list(prefix: string): Promise<string[]> {
    const found: string[] = [];
    let token: string | undefined;
    do {
        const res = await s3.send(
            new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        );
        for (const item of res.Contents ?? []) if (item.Key) found.push(item.Key);
        token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return found;
}

/** Deletes every object under a prefix and returns how many there were. */
export async function removePrefix(prefix: string): Promise<number> {
    const found = await list(prefix);
    for (let i = 0; i < found.length; i += 1000) {
        const batch = found.slice(i, i + 1000);
        await s3.send(
            new DeleteObjectsCommand({
                Bucket: bucket,
                Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
            }),
        );
    }
    return found.length;
}

export async function healthy(): Promise<boolean> {
    try {
        await s3.send(new HeadBucketCommand({ Bucket: bucket }));
        return true;
    } catch {
        return false;
    }
}
