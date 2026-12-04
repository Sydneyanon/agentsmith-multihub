const { treeDigest } = await import(`${process.argv[2]}/apps/api/src/engine/tools/tools-image.ts`);
for (const d of process.argv.slice(3)) console.log(d, treeDigest(d).slice(0, 16));
