/** The handwritten text of a tool hint: what is particular to its group. */
export const scriptsResourcesText = `A script runs JavaScript that calls the tools of this session; it is the way to do many reads in one
turn. The scripts guide says how to work with scripts.

Resources hold text a script or the model wrote: list, read, write, discard. A script saved as a
resource is run by its URI. Library scripts are run by their URI too; a library script hands its result over through resources: it stores the data in session resources and names them, each with what it holds, and the next steps.

Batch mode records calls and sends them together; background runs keep a long read running past one
call. Sessions: on Streamable HTTP a long session keeps its SAP connection between requests; on stdio
the leftover sessions of an ended process can be listed and logged off.
`;
