/** The handwritten text of a guide: its order of steps and its pitfalls. */
export const scriptsResourcesText = `A script runs JavaScript that calls the tools of this session; it is the way to do many reads in one
turn. The scripts guide says how to work with scripts.

Resources hold text a script or the model wrote: list, read, write, discard. A script saved as a
resource is run by its URI. Library scripts are run by their URI too.

Batch mode records calls and sends them together; background runs keep a long read running past one
call. Sessions: on Streamable HTTP a long session keeps its SAP connection between requests; on stdio
the leftover sessions of an ended process can be listed and logged off.
`;
