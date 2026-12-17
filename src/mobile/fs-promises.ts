export * from "./fs"; import { promises } from "./fs"; export const { readFile, writeFile, mkdir, readdir, stat, rename, rm, unlink } = promises; export default promises;
