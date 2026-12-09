const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export function createId(length = 8): string {
  let id = "";
  for (let i = 0; i < length; i++) {
    id += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return id;
}
