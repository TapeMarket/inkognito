// Circuit files for the one published circuit in use (1 note in, 2 notes out).
let files; export const load = f => { files = f; };
export default {getArtifact(n, c) { if (n !== 1 || c !== 2 || !files) throw Error('circuit not loaded'); return files; }, listArtifacts: () => [{nullifiers: 1, commitments: 2}]};
