/**
 * @script abapgit-branch-info
 * @description Reads what a remote abapGit branch would bring to a package — its commit and head,
 * the repository's access mode, and the folder logic and starting folder its .abapgit.xml sets —
 * through a temporary link: SAP answers a branch's settings for a package only for a linked
 * repository, so the script links it, reads, and removes the link it made.
 * @input {
 *   "type": "object",
 *   "description": "A workaround, not a read: ADT serves no read of a remote branch's settings for a package without a link (SAP's own branch-info service links the repository to the package, reads .abapgit.xml, removes the link and commits), so this script takes that route in the open, and the model decides whether to take it. It checks the remote first without a link (HandlerAbapGit external_repo: its access mode and branches; a branch the remote does not list is an error, nothing linked), then links the package to the remote on the branch (HandlerAbapGit link; on ABAP Cloud the link imports nothing), finds the link's repository key in the repository list (HandlerAbapGit repos for the package), reads the remote's .abapgit.xml (HandlerAbapGit file, version remote), and unlinks that repository (HandlerAbapGit unlink) — also when a read failed. Only the link this run made is removed: the server refuses any other unlink of the run, and where the unlink fails the run's cleanup tries it again and names it among its failures. A package already linked is refused by SAP at the link, and nothing is changed. ABAP Cloud only; served only under --allow-workaround.",
 *   "properties": {
 *     "url": {"type": "string", "description": "The remote repository URL over HTTPS, as the server's approved endpoints list it."},
 *     "branch": {"type": "string", "description": "The branch, as the check of the remote lists it (for example refs/heads/main)."},
 *     "package_name": {"type": "string", "description": "The ABAP package the repository would be linked to; it must not be linked already."},
 *     "transport_request": {"type": "string", "description": "The transport request the link is recorded in, where the package needs one."}
 *   },
 *   "required": ["url", "branch", "package_name"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. summary: routes (adt), url, branch, package_name, access_mode (PUBLIC or PRIVATE, as the remote check answers it), head ({ name, sha1, type, is_head }: the branch as the remote lists it), folder_logic (PREFIX or FULL, as .abapgit.xml sets it; '' where it sets none), starting_folder ('' where it sets none), repository_key (the key the temporary link had), unlinked (true where the unlink answered; false with unlink_failed, why, where it did not: the run's cleanup then tries again). data: settings, the text of the remote's .abapgit.xml as SAP sent it.",
 *   "properties": {
 *     "summary": {"type": "object"},
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads a remote abapGit branch's head, access mode and folder logic for a package, through a link it makes and removes.
 * @calls HandlerAbapGit external_repo
 * @calls HandlerAbapGit link
 * @calls HandlerAbapGit repos
 * @calls HandlerAbapGit file
 * @calls HandlerAbapGit unlink
 * @route adt: tool HandlerAbapGit
 * @kind cloud
 * @set compact
 * @group workaround
 */

/** The file abapGit keeps a repository's settings in, at its root. */
const SETTINGS_FILE = '.abapgit.xml';

/** A text argument, trimmed; an error names it where it is missing. */
function textArg(name) {
  const value = String(args[name] ?? '').trim();
  if (value === '') throw new Error(`${name} is required`);
  return value;
}

const url = textArg('url');
const branch = textArg('branch');
const packageName = textArg('package_name').toUpperCase();
const transport = String(args.transport_request ?? '').trim();

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** A tool's answer as text. Throws on an error, naming the tool. */
async function call(tool, input) {
  const answer = await mcp.call(tool, input, { session: 0 });
  const text = textOf(answer);
  if (answer.isError) throw new Error(`${tool}: ${text}`);
  return text;
}

/** The text between `<tag>` and `</tag>` in `xml`, trimmed; '' where it is not there. */
function element(xml, tag) {
  const open = `<${tag}>`;
  const start = xml.indexOf(open);
  if (start < 0) return '';
  const end = xml.indexOf(`</${tag}>`, start + open.length);
  return end < 0 ? '' : xml.slice(start + open.length, end).trim();
}

// The remote, without a link: its access mode and the branch.
const remote = JSON.parse(await call('HandlerAbapGit', { action: 'external_repo', url, detail: 'full' }));
const listed = (remote.branches ?? []).find((each) => each.name === branch);
if (listed === undefined) {
  throw new Error(`the remote does not list the branch ${branch}: nothing was linked`);
}

// The temporary link: SAP answers the branch's settings only for a linked repository.
await call('HandlerAbapGit', {
  action: 'link',
  package_name: packageName,
  url,
  branch,
  ...(transport === '' ? {} : { transport_request: transport }),
});

let key = '';
let settings = '';
let failure;
try {
  const repos = JSON.parse(await call('HandlerAbapGit', { action: 'repos', package_name: packageName, detail: 'full' }));
  key = (repos.repos ?? []).find((each) => String(each.package ?? '').toUpperCase() === packageName)?.key ?? '';
  if (key === '') throw new Error(`the repository list holds no link of ${packageName} after the link`);
  settings = await call('HandlerAbapGit', { action: 'file', repository_key: key, filename: SETTINGS_FILE, version: 'remote' });
} catch (error) {
  failure = error;
}

// Only the link this run made, also when a read failed; the run's cleanup tries again where it fails.
let unlinked = false;
let unlinkFailed;
if (key !== '') {
  const answer = await mcp.call('HandlerAbapGit', { action: 'unlink', repository_key: key }, { session: 0 });
  unlinked = !answer.isError;
  if (!unlinked) unlinkFailed = textOf(answer);
}
if (failure !== undefined) throw failure;

return {
  summary: {
    routes: ['adt'],
    url,
    branch,
    package_name: packageName,
    access_mode: String(remote.accessMode ?? ''),
    head: { name: listed.name, sha1: listed.sha1, type: listed.type, is_head: listed.isHead === true },
    folder_logic: element(settings, 'FOLDER_LOGIC'),
    starting_folder: element(settings, 'STARTING_FOLDER'),
    repository_key: key,
    unlinked,
    ...(unlinkFailed === undefined ? {} : { unlink_failed: unlinkFailed }),
  },
  data: { settings },
};
