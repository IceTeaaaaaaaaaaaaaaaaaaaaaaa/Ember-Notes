import { Buffer } from "buffer";
export const randomBytes = (n: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(n)));
export const randomUUID = () => crypto.randomUUID();
export default { randomBytes, randomUUID };
