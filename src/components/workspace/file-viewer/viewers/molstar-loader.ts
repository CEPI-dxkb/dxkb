export async function loadMolstar() {
  const [
    { createPluginUI },
    { renderReact18 },
    { DefaultPluginUISpec },
    { PluginConfig },
  ] = await Promise.all([
    import("molstar/lib/mol-plugin-ui"),
    import("molstar/lib/mol-plugin-ui/react18"),
    import("molstar/lib/mol-plugin-ui/spec"),
    import("molstar/lib/mol-plugin/config"),
  ]);

  return { createPluginUI, renderReact18, DefaultPluginUISpec, PluginConfig };
}

/**
 * The MolScript builder and the query runner, for code that selects residues
 * of a structure a plugin already shows (`molstar-residues.ts`). Dynamic like
 * `loadMolstar`, so a module that imports this file statically still keeps
 * Mol* out of its chunk.
 */
export async function loadMolstarSelection() {
  const [{ MolScriptBuilder }, { Script }, { StructureSelection }] =
    await Promise.all([
      import("molstar/lib/mol-script/language/builder"),
      import("molstar/lib/mol-script/script"),
      import("molstar/lib/mol-model/structure/query/selection"),
    ]);

  return { MolScriptBuilder, Script, StructureSelection };
}
