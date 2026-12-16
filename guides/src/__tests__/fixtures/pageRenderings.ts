/**
 * Every guide each set served before the prompt links (kind, caller,
 * part) existed, by `<set> <library|alone> <uri>`: the SHA-256 of its text,
 * recorded at 63f93bd77. A page rendered with no `Links.caller` must stay
 * byte-equal (`promptLinks.test.ts`). The index beside the library names
 * the analytics catalog, whose description lists its scripts: its entries
 * re-recorded when the composing scripts joined the library (2026-12-15).
 * Every index re-recorded when the use case `where-used` became
 * `find-usages` (2026-12-15): the index lists its URI. The three analytics
 * use cases with the chain step beside the library re-recorded when that
 * step named its own set's run tool alone (2026-12-15). find-usages
 * re-recorded when its first step's script advice became a step of its
 * own, left out of the tools prompt (owner, 2026-12-15). change-activate
 * and debug re-recorded when each gained its call-by-call steps beside the
 * one-script ones (review ruling, 2026-12-15). explain-report,
 * change-impact and find-usages on tiny re-recorded when their tool
 * tool steps became calls in a script of the model's own wherever only a
 * script holds the tool (the generic rule, 2026-12-15); every tiny page
 * that has such a step is re-recorded. Every index re-recorded, and the
 * class-enhancement workaround recorded, when that page joined (owner,
 * 2026-12-16). Every `scripts` guide re-recorded when its task route said
 * the client is given the run's result when it ends (08d69e8f7, 2026-12-16):
 * each differs from its recording by that sentence alone, checked. The
 * hint pages and the tool page that show `GetObjectOutline`'s advice
 * re-recorded for 504404b37 (its outline views), which left them
 * unrecorded: each hint page differs by that advice alone, checked. The
 * four analytics use cases re-recorded when they linked the function
 * modules, where-used and the searches their steps read (owner,
 * 2026-12-16).
 */
export const PAGE_RENDERINGS: Readonly<Record<string, string>> = {
  'core library mcp-abap://guide/index':
    '7e95956e35cd29c7e76742bc6a579ba22563f4758c3d7a661761530a2548f7c1',
  'core library mcp-abap://guide/scripts':
    '2db034aec0f92fb6e73604617580f57d1bb0da1a98952cac977b90a192a7c6ce',
  'core library mcp-abap://guide/tool-search':
    'c0834e282b24df454f95d8e2bbe180bc1cf6f245e3bcb1c7ef27161c672b17b2',
  'core library mcp-abap://guide/tools/class-interface':
    'b049a302d8e90b9d152c7ea7590d7d63266c2d72923734be9eb845eb9d7cd0ad',
  'core library mcp-abap://guide/tools/program-include':
    'd6928a7cea51c9ae97683902659657575c731e1dac91a0a18f4d2d6bc73cc023',
  'core library mcp-abap://guide/tools/function':
    'a6b63f4f3ea79802064681da1ec956031a9e0445ad9636225f232ab6fa7c92e8',
  'core library mcp-abap://guide/tools/cds':
    'd45031c5d680972aebe73cf1c4c5a6529d4443955f351886f7aef476d1ef55f6',
  'core library mcp-abap://guide/tools/ddic':
    '22df05af9968d45ff8811d2656be96833d668d6b22b349fa4614e5c5cea0e56a',
  'core library mcp-abap://guide/tools/rap':
    'e76cf854bde5e27dbf88f871d6016811a08b7ff6bfe209ee21406f25c617d27f',
  'core library mcp-abap://guide/tools/package':
    'cae4d6a8007b875f60cc5bfbeba7717d79c9d0c0577d7527ec4c9abae24a8dd3',
  'core library mcp-abap://guide/tools/transport':
    'd03bc5014279b167aeb0f3849311766de2ccdd983a0a247488009ecaabd8e83e',
  'core library mcp-abap://guide/tools/search':
    '0c46466ea660d8422f15842fe7121308c38440ba091ceaf91599536a0c3dd2aa',
  'core library mcp-abap://guide/tools/debugger':
    '2b577ec71bf145badf2fa6e5ef41cd2b09df3f24d201cd42cbdc8b5ff89b7769',
  'core library mcp-abap://guide/tools/runtime-trace':
    'd48ec79f1bde0e5e3a1be08da1e28f55a16dfa878eab4099fb11cb30770d7ced',
  'core library mcp-abap://guide/tools/scripts-resources':
    '2e0979b9dd03bea3c590dc7348dfae0ea5aab748e4f3790c0adc3a4df69c7f16',
  'core library mcp-abap://guide/usecase/analytics/explain-report':
    'acc68a2cacdec490d1596fc7109c1e16636691ee3e6cbecda37187581dc2cbe5',
  'core library mcp-abap://guide/usecase/analytics/change-impact':
    'af265baf199a081895ffbc5b8e14d8000dfb7da747a499ad197bd5f6bf6c2e5c',
  'core library mcp-abap://guide/usecase/analytics/find-usages':
    'e5dab4baed783b9a9dbe924767567ec8a94b6f510f102ada63123f4517405b65',
  'core library mcp-abap://guide/usecase/analytics/document-development':
    '49dfcc5cff1e2d29f019952dc607eb64ab439c40bf8101492cd31bbb969e8136',
  'core library mcp-abap://guide/usecase/development/change-activate':
    '80d689b03fffaa3bffc7b5e3c56a14c9730c592181c7cb3a4e9de23faed1cd9c',
  'core library mcp-abap://guide/usecase/development/create-rap':
    '9bf40b041744e789c1279fbc1e6cd96ba5a613b06859a4b71845530ca63f6c8b',
  'core library mcp-abap://guide/usecase/development/run-class-or-fm':
    '0960e7fd71ab27532299b169b3a535006199a28979f01a5821b208715535777f',
  'core library mcp-abap://guide/usecase/support/debug':
    '104e8e88fa32fc8e7edc45231376b15e0387f0d1aa8e7ee2acba29220ee853b4',
  'core library mcp-abap://guide/usecase/support/dump-analysis':
    'ab7529d679189e83ebf2a687f26c2920b85e9397629d247d34087c0f07b09da4',
  'core library mcp-abap://guide/usecase/support/trace-profile':
    '9f8fead345d4456892ebf64683eb2c3e9d7ebdbea21a12d41cfdfe72298f1f55',
  'core library mcp-abap://guide/workaround/helper-class':
    'cf5535b59148a7db112edf938725fc5e35ee447c5e39d99b51c543e603000f1a',
  'core library mcp-abap://guide/workaround/run-sequence':
    'c0e47b5210143245315336501305d6162dd62a3c7834afb7545445a9670928d6',
  'core library mcp-abap://guide/workaround/customizing':
    '24d093cb5625f41fb51883c6ef27b7c669650b7c729cd926dfe72943a0335634',
  'core library mcp-abap://guide/workaround/logs':
    '7159a5116fbaab24de9c369a701a821bb69ca9e046d0517fcfa3681c5ad5a805',
  'core library mcp-abap://guide/workaround/texts':
    '27d2551267afb2a541353a17a8bf05ed4099e82854cf4bfbff35ce2070857161',
  'core library mcp-abap://guide/workaround/field-catalog':
    '842c635161051678c2b5e08eeca7f0d74186b6a4e0d6c25da879467c6a7e01ee',
  'core library mcp-abap://guide/workaround/transport-keys':
    'd1994be9df5b88dbccb1d13883d82ef702669cafc909fae2cedc5423c2616289',
  'core library mcp-abap://guide/workaround/version-history':
    'd0a50e84cea0d46056f472226433eb97290ba31090c386610843a9b1a612630b',
  'core library mcp-abap://guide/workaround/class-enhancement':
    '2be1d430930a8460c461d0e427000ed6503f2968e1b36d49884bf6538c95b78b',
  'core alone mcp-abap://guide/index':
    '02e055c20182dcb263d361f044e1a4e3c376895ece98334fa1ba6cbed3c86896',
  'core alone mcp-abap://guide/scripts':
    'db463ddcd94745aa8a4601d64fb9b2ee717599a31c210a31ce0cd24ca86ff0c2',
  'core alone mcp-abap://guide/tool-search':
    'c0834e282b24df454f95d8e2bbe180bc1cf6f245e3bcb1c7ef27161c672b17b2',
  'core alone mcp-abap://guide/tools/class-interface':
    '06327284eb39a6da7942c91a2239987670168d509d3154206c612df2d71ad181',
  'core alone mcp-abap://guide/tools/program-include':
    '55669290689171f52a378e868a7d1b183150e8b646845e68b358423e4a93ffe6',
  'core alone mcp-abap://guide/tools/function':
    'a6b63f4f3ea79802064681da1ec956031a9e0445ad9636225f232ab6fa7c92e8',
  'core alone mcp-abap://guide/tools/cds':
    'd45031c5d680972aebe73cf1c4c5a6529d4443955f351886f7aef476d1ef55f6',
  'core alone mcp-abap://guide/tools/ddic':
    '22df05af9968d45ff8811d2656be96833d668d6b22b349fa4614e5c5cea0e56a',
  'core alone mcp-abap://guide/tools/rap':
    'e76cf854bde5e27dbf88f871d6016811a08b7ff6bfe209ee21406f25c617d27f',
  'core alone mcp-abap://guide/tools/package':
    'cae4d6a8007b875f60cc5bfbeba7717d79c9d0c0577d7527ec4c9abae24a8dd3',
  'core alone mcp-abap://guide/tools/transport':
    'd03bc5014279b167aeb0f3849311766de2ccdd983a0a247488009ecaabd8e83e',
  'core alone mcp-abap://guide/tools/search':
    '0c46466ea660d8422f15842fe7121308c38440ba091ceaf91599536a0c3dd2aa',
  'core alone mcp-abap://guide/tools/debugger':
    '2b577ec71bf145badf2fa6e5ef41cd2b09df3f24d201cd42cbdc8b5ff89b7769',
  'core alone mcp-abap://guide/tools/runtime-trace':
    'd48ec79f1bde0e5e3a1be08da1e28f55a16dfa878eab4099fb11cb30770d7ced',
  'core alone mcp-abap://guide/tools/scripts-resources':
    '2e0979b9dd03bea3c590dc7348dfae0ea5aab748e4f3790c0adc3a4df69c7f16',
  'core alone mcp-abap://guide/usecase/analytics/explain-report':
    'b8aa1fd101370e868b069395df264d6cc85a9a9f9e4c91940246d162bb4cab6c',
  'core alone mcp-abap://guide/usecase/analytics/change-impact':
    'dfc158149a321b4cfbacdbe031badddc2542f2d429bb27dd0b1b4ab3ae5dac81',
  'core alone mcp-abap://guide/usecase/analytics/find-usages':
    '6220846efa57cc46778608cfcbf0c44f04cf5e7358ccfeb3cf8dda7ceb6f7fc8',
  'core alone mcp-abap://guide/usecase/analytics/document-development':
    '180bc8f1c65f16db0b6868c2f75e98ea59af0b26fb891b330cb1d57a7297ea52',
  'core alone mcp-abap://guide/usecase/development/change-activate':
    '80d689b03fffaa3bffc7b5e3c56a14c9730c592181c7cb3a4e9de23faed1cd9c',
  'core alone mcp-abap://guide/usecase/development/create-rap':
    '9bf40b041744e789c1279fbc1e6cd96ba5a613b06859a4b71845530ca63f6c8b',
  'core alone mcp-abap://guide/usecase/development/run-class-or-fm':
    '0960e7fd71ab27532299b169b3a535006199a28979f01a5821b208715535777f',
  'core alone mcp-abap://guide/usecase/support/debug':
    '104e8e88fa32fc8e7edc45231376b15e0387f0d1aa8e7ee2acba29220ee853b4',
  'core alone mcp-abap://guide/usecase/support/dump-analysis':
    'de87167ceb7faabd6e5423a2325cda71904d3a4eca704906c5145344416af29e',
  'core alone mcp-abap://guide/usecase/support/trace-profile':
    '9f8fead345d4456892ebf64683eb2c3e9d7ebdbea21a12d41cfdfe72298f1f55',
  'core alone mcp-abap://guide/workaround/helper-class':
    '536cd57683fc59012f03df0db12bc26bb321c9f0f22cc714974e70e8a1c5aa21',
  'core alone mcp-abap://guide/workaround/run-sequence':
    'c0e47b5210143245315336501305d6162dd62a3c7834afb7545445a9670928d6',
  'core alone mcp-abap://guide/workaround/customizing':
    '24d093cb5625f41fb51883c6ef27b7c669650b7c729cd926dfe72943a0335634',
  'core alone mcp-abap://guide/workaround/logs':
    'b9928b2b1a86caa668a547705337e86d9679e70988fcac667f3b839cc09fa1cc',
  'core alone mcp-abap://guide/workaround/texts':
    '1a255565be596564cee86ea1335f9e94e996f60bcd4cab2f5b260839fdb8dbf3',
  'core alone mcp-abap://guide/workaround/field-catalog':
    'b027f941b2d64bcff690081f9dbea22339adb9cb601de165959258c0fd091a98',
  'core alone mcp-abap://guide/workaround/transport-keys':
    'a210512ead305aad37c5a359e4131c5c2f949dc6dd87c68c6b484812fa55419c',
  'core alone mcp-abap://guide/workaround/version-history':
    '7958ceaebcf516a2749a44d2ab09ffb4ceecb4919bde6c2da3feb87567faa3b6',
  'core alone mcp-abap://guide/workaround/class-enhancement':
    '29463ee891e2c960876a3784721ec5362057121e8addc4a7b4d21ec7d282d8b1',
  'core-ro library mcp-abap://guide/index':
    '0a73fe1f59a6e70f33681bc91d6d879051646bf05ae5b942926e6c0208ed13ba',
  'core-ro library mcp-abap://guide/scripts':
    '8cd6eed72d2ec538fca499e16e4b04e10a8a96e15d8069e0dbd98d3933afe625',
  'core-ro library mcp-abap://guide/tool-search':
    '16b8403e95eeaf65949b88123c57063e668615cd216160bb1627f991551102f6',
  'core-ro library mcp-abap://guide/tools/class-interface':
    'fbed7bc17c618e1482cd1fc2c172784817b3b0f1000061138cea7cf520d2bbb8',
  'core-ro library mcp-abap://guide/tools/program-include':
    '3abf0e12382b8fbb680357f069b836a1844615788421be75ba1799b8a26fd08b',
  'core-ro library mcp-abap://guide/tools/function':
    '7f760d3a7e89a9febbbcf55255b9c1ad206dd38072b2ceee48fa4be4bf2e49a8',
  'core-ro library mcp-abap://guide/tools/cds':
    'e47699fc9491936c4da954df816eab04c22f5c2acf14eda025f957e574965b06',
  'core-ro library mcp-abap://guide/tools/ddic':
    'fb0de1f6ced16678886797cc974cd558a5082a743a2a6d79499c24ab35141699',
  'core-ro library mcp-abap://guide/tools/rap':
    '12aab42ae3ecc36a9a856ba5cfd268e2b1f5e6f40f1658cbac76b72552194fdb',
  'core-ro library mcp-abap://guide/tools/package':
    '1bf9b56e9673b95fe309828ec964f3b33ffaeb85f383f4058db7e751f84b367f',
  'core-ro library mcp-abap://guide/tools/transport':
    'e054e0a0ff20abfbe73bb4a548535bec1de43b655c4679913cd9829c11b1e8b8',
  'core-ro library mcp-abap://guide/tools/search':
    '0c46466ea660d8422f15842fe7121308c38440ba091ceaf91599536a0c3dd2aa',
  'core-ro library mcp-abap://guide/tools/debugger':
    '528c90a8eb0586a9b3e145a62791fd4dcb80531a621656e0fd00635bd089ba6c',
  'core-ro library mcp-abap://guide/tools/runtime-trace':
    '37cae6bf7b4d79af2a03cff29303dd04f2e05e6ac0c65d989a76368506f39033',
  'core-ro library mcp-abap://guide/tools/scripts-resources':
    '1d46a193ba6828d0425737d51b9aed8d1ce3a01b178208c6f8f5b71bba37d4de',
  'core-ro library mcp-abap://guide/usecase/analytics/explain-report':
    'acc68a2cacdec490d1596fc7109c1e16636691ee3e6cbecda37187581dc2cbe5',
  'core-ro library mcp-abap://guide/usecase/analytics/change-impact':
    'af265baf199a081895ffbc5b8e14d8000dfb7da747a499ad197bd5f6bf6c2e5c',
  'core-ro library mcp-abap://guide/usecase/analytics/find-usages':
    'e5dab4baed783b9a9dbe924767567ec8a94b6f510f102ada63123f4517405b65',
  'core-ro library mcp-abap://guide/usecase/analytics/document-development':
    '49dfcc5cff1e2d29f019952dc607eb64ab439c40bf8101492cd31bbb969e8136',
  'core-ro library mcp-abap://guide/usecase/support/dump-analysis':
    'ab7529d679189e83ebf2a687f26c2920b85e9397629d247d34087c0f07b09da4',
  'core-ro alone mcp-abap://guide/index':
    '7fd3109434e92319cda591342ac8dd983d544e988cf0651ff0a3fa5897499117',
  'core-ro alone mcp-abap://guide/scripts':
    '2a385d0aaabd5eaf4d4844f70d9798ec07ffd9af6a9689454c0d19ad0d7f2d18',
  'core-ro alone mcp-abap://guide/tool-search':
    '16b8403e95eeaf65949b88123c57063e668615cd216160bb1627f991551102f6',
  'core-ro alone mcp-abap://guide/tools/class-interface':
    'fbed7bc17c618e1482cd1fc2c172784817b3b0f1000061138cea7cf520d2bbb8',
  'core-ro alone mcp-abap://guide/tools/program-include':
    '3abf0e12382b8fbb680357f069b836a1844615788421be75ba1799b8a26fd08b',
  'core-ro alone mcp-abap://guide/tools/function':
    '7f760d3a7e89a9febbbcf55255b9c1ad206dd38072b2ceee48fa4be4bf2e49a8',
  'core-ro alone mcp-abap://guide/tools/cds':
    'e47699fc9491936c4da954df816eab04c22f5c2acf14eda025f957e574965b06',
  'core-ro alone mcp-abap://guide/tools/ddic':
    'fb0de1f6ced16678886797cc974cd558a5082a743a2a6d79499c24ab35141699',
  'core-ro alone mcp-abap://guide/tools/rap':
    '12aab42ae3ecc36a9a856ba5cfd268e2b1f5e6f40f1658cbac76b72552194fdb',
  'core-ro alone mcp-abap://guide/tools/package':
    '1bf9b56e9673b95fe309828ec964f3b33ffaeb85f383f4058db7e751f84b367f',
  'core-ro alone mcp-abap://guide/tools/transport':
    'e054e0a0ff20abfbe73bb4a548535bec1de43b655c4679913cd9829c11b1e8b8',
  'core-ro alone mcp-abap://guide/tools/search':
    '0c46466ea660d8422f15842fe7121308c38440ba091ceaf91599536a0c3dd2aa',
  'core-ro alone mcp-abap://guide/tools/debugger':
    '528c90a8eb0586a9b3e145a62791fd4dcb80531a621656e0fd00635bd089ba6c',
  'core-ro alone mcp-abap://guide/tools/runtime-trace':
    '37cae6bf7b4d79af2a03cff29303dd04f2e05e6ac0c65d989a76368506f39033',
  'core-ro alone mcp-abap://guide/tools/scripts-resources':
    '1d46a193ba6828d0425737d51b9aed8d1ce3a01b178208c6f8f5b71bba37d4de',
  'core-ro alone mcp-abap://guide/usecase/analytics/explain-report':
    'b8aa1fd101370e868b069395df264d6cc85a9a9f9e4c91940246d162bb4cab6c',
  'core-ro alone mcp-abap://guide/usecase/analytics/change-impact':
    'dfc158149a321b4cfbacdbe031badddc2542f2d429bb27dd0b1b4ab3ae5dac81',
  'core-ro alone mcp-abap://guide/usecase/analytics/find-usages':
    '6220846efa57cc46778608cfcbf0c44f04cf5e7358ccfeb3cf8dda7ceb6f7fc8',
  'core-ro alone mcp-abap://guide/usecase/analytics/document-development':
    '180bc8f1c65f16db0b6868c2f75e98ea59af0b26fb891b330cb1d57a7297ea52',
  'core-ro alone mcp-abap://guide/usecase/support/dump-analysis':
    'de87167ceb7faabd6e5423a2325cda71904d3a4eca704906c5145344416af29e',
  'compact library mcp-abap://guide/index':
    '7e95956e35cd29c7e76742bc6a579ba22563f4758c3d7a661761530a2548f7c1',
  'compact library mcp-abap://guide/scripts':
    'a9c5f9a298f26bb10e321e2432c027213a57f9bcfed2bcbd0f5597df2b41856f',
  'compact library mcp-abap://guide/tool-search':
    '7550f8f15a4e8d9df37a3ce47d1dc971850bdb9a099f92be3cc8d991b705c973',
  'compact library mcp-abap://guide/tools/class-interface':
    'a9c07b51b9489d7e4d8e23379927b753d557a117401dc8ae3b74e28e7e52a620',
  'compact library mcp-abap://guide/tools/program-include':
    '1360d63c7f1a288daf53a1f7a8def6c9851c81d5bf8e2bc7853e921886673821',
  'compact library mcp-abap://guide/tools/function':
    '5ecf9e22afb814f7f9d6281f9473008c0a996d75be789a94a835a7f4a848ef85',
  'compact library mcp-abap://guide/tools/cds':
    'e4040edf11f183776096b43df9134de6217bf30aea51bd508b00b419407e3cac',
  'compact library mcp-abap://guide/tools/ddic':
    'f697c84549770a97d5437e04c359c20400184b5fb0f77c24654bf44c4ca5b6a7',
  'compact library mcp-abap://guide/tools/rap':
    'cb7d9d2d929fd510f810b04108ceb0fa804ba5b1e23d4c13b3d719b1f9193115',
  'compact library mcp-abap://guide/tools/package':
    '6dc250ded26c832fb304178ef47fa6f8a4edd4d6ff203cae71f7ad86d111b7fb',
  'compact library mcp-abap://guide/tools/transport':
    '8cc8ba0e03e47c7d13f40c73737572db5a6631a5d01026cf4c86e75cd9c3ad23',
  'compact library mcp-abap://guide/tools/search':
    '6950a260ea5c8462e3505c69899905b9da3684a2bbce8a45d58e2bf72ef06e4d',
  'compact library mcp-abap://guide/tools/debugger':
    '8193f170ae24ad0ffce51d741ad85ae8f9e8313535a6869f81a4c22b176901e1',
  'compact library mcp-abap://guide/tools/runtime-trace':
    'eec0145f88c6c423ea45570e3b1bc670c89a3c90d281cfcd63926e1361d646bf',
  'compact library mcp-abap://guide/tools/scripts-resources':
    'd84594db10ce58ac769afbe641bfef03616d1f9e6115ae1add05c063f1bf84e8',
  'compact library mcp-abap://guide/usecase/analytics/explain-report':
    '24accc38c99a712c5597c1cdb4057a4680eb940b97f395beb5692d8c6f9daf55',
  'compact library mcp-abap://guide/usecase/analytics/change-impact':
    '08df1e06ce7cd77751fa2c399220b4fa224ced235180f97fe77233c42a14309c',
  'compact library mcp-abap://guide/usecase/analytics/find-usages':
    '3da34c47ca91f9503ba7fda747538811151c084474e1de9886223367227401ce',
  'compact library mcp-abap://guide/usecase/analytics/document-development':
    '1a864ed816b1135e50e73994555656955d5424d99f78e3290857da54795c27bb',
  'compact library mcp-abap://guide/usecase/development/change-activate':
    'b8248895f0345140540465b16bed3781808fc278bf5369fc692ec3df0aa1b987',
  'compact library mcp-abap://guide/usecase/development/create-rap':
    '3c73a014b8de901223236fa8f2f2415f713fa1a41322611f87cb8183ffdb538f',
  'compact library mcp-abap://guide/usecase/development/run-class-or-fm':
    'a1ad8bbd1aa1f8b34723ae26d3ceeca1bd82c253da5665538d884a804392b44e',
  'compact library mcp-abap://guide/usecase/support/debug':
    '62e82fa31f54646ac0a3052d0cbee8c7031292a92cd7619a8331d08e445fee96',
  'compact library mcp-abap://guide/usecase/support/dump-analysis':
    '5aa20a206e405934e8b5f3a839901010ba88ae945baa934a275bd6a6ff71e258',
  'compact library mcp-abap://guide/usecase/support/trace-profile':
    '48e8c9a9ef61aff238fc486e0ffe46bb754d4eb12f0912842a2ecb267f134171',
  'compact library mcp-abap://guide/workaround/helper-class':
    '524e147d3f66551f014a0015a4a400b3306dd26a716d1e2d784284adc5038f4d',
  'compact library mcp-abap://guide/workaround/run-sequence':
    '823385a99be84dbfb801142341396e2886039ff96cf6c41027f11cbc382cef33',
  'compact library mcp-abap://guide/workaround/customizing':
    '24d093cb5625f41fb51883c6ef27b7c669650b7c729cd926dfe72943a0335634',
  'compact library mcp-abap://guide/workaround/logs':
    'b964d5de1f9a56dfab40aa54573fc1e9ccacd4ae4633c62d6f3dac83f67b981e',
  'compact library mcp-abap://guide/workaround/texts':
    '27d2551267afb2a541353a17a8bf05ed4099e82854cf4bfbff35ce2070857161',
  'compact library mcp-abap://guide/workaround/field-catalog':
    '842c635161051678c2b5e08eeca7f0d74186b6a4e0d6c25da879467c6a7e01ee',
  'compact library mcp-abap://guide/workaround/transport-keys':
    'd1994be9df5b88dbccb1d13883d82ef702669cafc909fae2cedc5423c2616289',
  'compact library mcp-abap://guide/workaround/version-history':
    '796ba751a9bde12b3c6b6a285784566783b260f1bb542ab0524dab0c3a6dc713',
  'compact library mcp-abap://guide/workaround/class-enhancement':
    '2be1d430930a8460c461d0e427000ed6503f2968e1b36d49884bf6538c95b78b',
  'compact alone mcp-abap://guide/index':
    '02e055c20182dcb263d361f044e1a4e3c376895ece98334fa1ba6cbed3c86896',
  'compact alone mcp-abap://guide/scripts':
    '6e170614dfb3c5dfb030d1d5b814f372a32e317931207c3d1371eed632432896',
  'compact alone mcp-abap://guide/tool-search':
    '7550f8f15a4e8d9df37a3ce47d1dc971850bdb9a099f92be3cc8d991b705c973',
  'compact alone mcp-abap://guide/tools/class-interface':
    'c1cfdec2fc0c8cae756274a89872fd3d1ce1caaa361269c49b9f5bb7a7718ad3',
  'compact alone mcp-abap://guide/tools/program-include':
    '1360d63c7f1a288daf53a1f7a8def6c9851c81d5bf8e2bc7853e921886673821',
  'compact alone mcp-abap://guide/tools/function':
    '5ecf9e22afb814f7f9d6281f9473008c0a996d75be789a94a835a7f4a848ef85',
  'compact alone mcp-abap://guide/tools/cds':
    'e4040edf11f183776096b43df9134de6217bf30aea51bd508b00b419407e3cac',
  'compact alone mcp-abap://guide/tools/ddic':
    'f697c84549770a97d5437e04c359c20400184b5fb0f77c24654bf44c4ca5b6a7',
  'compact alone mcp-abap://guide/tools/rap':
    'cb7d9d2d929fd510f810b04108ceb0fa804ba5b1e23d4c13b3d719b1f9193115',
  'compact alone mcp-abap://guide/tools/package':
    '6dc250ded26c832fb304178ef47fa6f8a4edd4d6ff203cae71f7ad86d111b7fb',
  'compact alone mcp-abap://guide/tools/transport':
    '8cc8ba0e03e47c7d13f40c73737572db5a6631a5d01026cf4c86e75cd9c3ad23',
  'compact alone mcp-abap://guide/tools/search':
    '6950a260ea5c8462e3505c69899905b9da3684a2bbce8a45d58e2bf72ef06e4d',
  'compact alone mcp-abap://guide/tools/debugger':
    '8193f170ae24ad0ffce51d741ad85ae8f9e8313535a6869f81a4c22b176901e1',
  'compact alone mcp-abap://guide/tools/runtime-trace':
    'eec0145f88c6c423ea45570e3b1bc670c89a3c90d281cfcd63926e1361d646bf',
  'compact alone mcp-abap://guide/tools/scripts-resources':
    'd84594db10ce58ac769afbe641bfef03616d1f9e6115ae1add05c063f1bf84e8',
  'compact alone mcp-abap://guide/usecase/analytics/explain-report':
    '2476a169f8add56db9142231f79953c0eb52bd5d2e34d1adf5f99b8a8b004a03',
  'compact alone mcp-abap://guide/usecase/analytics/change-impact':
    '8681389a24f9724b341606c9f55c438ead080d6288be5a8ed89623f930b9ee2d',
  'compact alone mcp-abap://guide/usecase/analytics/find-usages':
    '9a8b34cdd62b9ff2bdae3e99eee279ee383468461eae4fcf47dd329d61d31927',
  'compact alone mcp-abap://guide/usecase/analytics/document-development':
    '81120c4a74147a178b8e7565e7be59c772021d07698c6e2721b517b479dd2206',
  'compact alone mcp-abap://guide/usecase/development/change-activate':
    'b8248895f0345140540465b16bed3781808fc278bf5369fc692ec3df0aa1b987',
  'compact alone mcp-abap://guide/usecase/development/create-rap':
    '3c73a014b8de901223236fa8f2f2415f713fa1a41322611f87cb8183ffdb538f',
  'compact alone mcp-abap://guide/usecase/development/run-class-or-fm':
    'a1ad8bbd1aa1f8b34723ae26d3ceeca1bd82c253da5665538d884a804392b44e',
  'compact alone mcp-abap://guide/usecase/support/debug':
    '62e82fa31f54646ac0a3052d0cbee8c7031292a92cd7619a8331d08e445fee96',
  'compact alone mcp-abap://guide/usecase/support/dump-analysis':
    'b34658646fce345b43cd80834888b2cadb80d1001d794d8c79ebc229f00e90c7',
  'compact alone mcp-abap://guide/usecase/support/trace-profile':
    '48e8c9a9ef61aff238fc486e0ffe46bb754d4eb12f0912842a2ecb267f134171',
  'compact alone mcp-abap://guide/workaround/helper-class':
    '69ad3a964a7ce52ad52ce446c3a867ed66b155c90a364db4f91d1a03cd84382b',
  'compact alone mcp-abap://guide/workaround/run-sequence':
    '823385a99be84dbfb801142341396e2886039ff96cf6c41027f11cbc382cef33',
  'compact alone mcp-abap://guide/workaround/customizing':
    '24d093cb5625f41fb51883c6ef27b7c669650b7c729cd926dfe72943a0335634',
  'compact alone mcp-abap://guide/workaround/logs':
    '0fd03f3d32e921c6f5e5b0b9bb3623776d0e3102a89034f5a596273777720043',
  'compact alone mcp-abap://guide/workaround/texts':
    '1a255565be596564cee86ea1335f9e94e996f60bcd4cab2f5b260839fdb8dbf3',
  'compact alone mcp-abap://guide/workaround/field-catalog':
    'b027f941b2d64bcff690081f9dbea22339adb9cb601de165959258c0fd091a98',
  'compact alone mcp-abap://guide/workaround/transport-keys':
    'a210512ead305aad37c5a359e4131c5c2f949dc6dd87c68c6b484812fa55419c',
  'compact alone mcp-abap://guide/workaround/version-history':
    '022d0b8d2fac63fa8fb086f33da78b5c95b3c9ca390b430a08977f37ac42efee',
  'compact alone mcp-abap://guide/workaround/class-enhancement':
    '29463ee891e2c960876a3784721ec5362057121e8addc4a7b4d21ec7d282d8b1',
  'compact-ro library mcp-abap://guide/index':
    'd5205032d565e1bc21d493f47e63f3da0753232ac359bbe4ad25bd797d193b0b',
  'compact-ro library mcp-abap://guide/scripts':
    'e692b8cbbbbfc3799484fc644d0eee055e0eca9d6aaa9ad5ab4dbe0daa016415',
  'compact-ro library mcp-abap://guide/tool-search':
    '8c6b8faf4d06170c49b738f8ac947c4c9bb9042d763525f12467d29f2f4d5047',
  'compact-ro library mcp-abap://guide/tools/class-interface':
    '711a9396f4f75b9cedb238fc3be7579c089604fa58dff88f92b73a6ea5df4857',
  'compact-ro library mcp-abap://guide/tools/program-include':
    '6d1b3813695a5a146858a2fb65692410f205550268cd12869163bacc8d3c328c',
  'compact-ro library mcp-abap://guide/tools/function':
    '4885f143903e80c20520ab90ea7b564920f12527401d9e727b4defa24838318c',
  'compact-ro library mcp-abap://guide/tools/cds':
    '5015745e1e39db59ebc3793fd19b501462205ce7da082d72c861b7c61d34b448',
  'compact-ro library mcp-abap://guide/tools/ddic':
    'b509cfd5971d327cbd47d7f1b75af56830a5f18b0c26bf58a6bd01cbea1ad777',
  'compact-ro library mcp-abap://guide/tools/rap':
    '1c2fb9b5dac8540cbf29859cada299475756148f47ec8fa881a71c1f1f3e77f4',
  'compact-ro library mcp-abap://guide/tools/package':
    '12d30b7d43cdd5539bfe15a7c5c9ff941bb04855945bb86e0c7a3a6ac962ab5a',
  'compact-ro library mcp-abap://guide/tools/transport':
    '99f4e1ccd5489babd7dd94ba09fd2c8132173b7f678ca4058d5c5f9d31c2889e',
  'compact-ro library mcp-abap://guide/tools/search':
    '6950a260ea5c8462e3505c69899905b9da3684a2bbce8a45d58e2bf72ef06e4d',
  'compact-ro library mcp-abap://guide/tools/runtime-trace':
    'd080c795973984e4cf2ae2a6849456eb38dab915a174f1078ede308249e651ed',
  'compact-ro library mcp-abap://guide/tools/scripts-resources':
    '90d41bd69c1933640a513ba9e803a410ad17b273a42b01200ede8da350ea5085',
  'compact-ro library mcp-abap://guide/usecase/analytics/explain-report':
    '24accc38c99a712c5597c1cdb4057a4680eb940b97f395beb5692d8c6f9daf55',
  'compact-ro library mcp-abap://guide/usecase/analytics/change-impact':
    '08df1e06ce7cd77751fa2c399220b4fa224ced235180f97fe77233c42a14309c',
  'compact-ro library mcp-abap://guide/usecase/analytics/find-usages':
    '3da34c47ca91f9503ba7fda747538811151c084474e1de9886223367227401ce',
  'compact-ro library mcp-abap://guide/usecase/analytics/document-development':
    '1a864ed816b1135e50e73994555656955d5424d99f78e3290857da54795c27bb',
  'compact-ro library mcp-abap://guide/usecase/support/dump-analysis':
    '4fa86577788640eb1e6200ce57798ad082872dcebbfb26e5b3539cced5a7929c',
  'compact-ro alone mcp-abap://guide/index':
    'a7d2777982a7f8cc616b7a2500704e0fadc9543f2c5945542551caa0d9d3cd20',
  'compact-ro alone mcp-abap://guide/scripts':
    '17c3e0d6e8c56e77c91c3727d54f390d74ff986ca24276b86391ef0c06b13352',
  'compact-ro alone mcp-abap://guide/tool-search':
    '8c6b8faf4d06170c49b738f8ac947c4c9bb9042d763525f12467d29f2f4d5047',
  'compact-ro alone mcp-abap://guide/tools/class-interface':
    '711a9396f4f75b9cedb238fc3be7579c089604fa58dff88f92b73a6ea5df4857',
  'compact-ro alone mcp-abap://guide/tools/program-include':
    '6d1b3813695a5a146858a2fb65692410f205550268cd12869163bacc8d3c328c',
  'compact-ro alone mcp-abap://guide/tools/function':
    '4885f143903e80c20520ab90ea7b564920f12527401d9e727b4defa24838318c',
  'compact-ro alone mcp-abap://guide/tools/cds':
    '5015745e1e39db59ebc3793fd19b501462205ce7da082d72c861b7c61d34b448',
  'compact-ro alone mcp-abap://guide/tools/ddic':
    'b509cfd5971d327cbd47d7f1b75af56830a5f18b0c26bf58a6bd01cbea1ad777',
  'compact-ro alone mcp-abap://guide/tools/rap':
    '1c2fb9b5dac8540cbf29859cada299475756148f47ec8fa881a71c1f1f3e77f4',
  'compact-ro alone mcp-abap://guide/tools/package':
    '12d30b7d43cdd5539bfe15a7c5c9ff941bb04855945bb86e0c7a3a6ac962ab5a',
  'compact-ro alone mcp-abap://guide/tools/transport':
    '99f4e1ccd5489babd7dd94ba09fd2c8132173b7f678ca4058d5c5f9d31c2889e',
  'compact-ro alone mcp-abap://guide/tools/search':
    '6950a260ea5c8462e3505c69899905b9da3684a2bbce8a45d58e2bf72ef06e4d',
  'compact-ro alone mcp-abap://guide/tools/runtime-trace':
    'd080c795973984e4cf2ae2a6849456eb38dab915a174f1078ede308249e651ed',
  'compact-ro alone mcp-abap://guide/tools/scripts-resources':
    '90d41bd69c1933640a513ba9e803a410ad17b273a42b01200ede8da350ea5085',
  'compact-ro alone mcp-abap://guide/usecase/analytics/explain-report':
    '2476a169f8add56db9142231f79953c0eb52bd5d2e34d1adf5f99b8a8b004a03',
  'compact-ro alone mcp-abap://guide/usecase/analytics/change-impact':
    '8681389a24f9724b341606c9f55c438ead080d6288be5a8ed89623f930b9ee2d',
  'compact-ro alone mcp-abap://guide/usecase/analytics/find-usages':
    '9a8b34cdd62b9ff2bdae3e99eee279ee383468461eae4fcf47dd329d61d31927',
  'compact-ro alone mcp-abap://guide/usecase/analytics/document-development':
    '81120c4a74147a178b8e7565e7be59c772021d07698c6e2721b517b479dd2206',
  'compact-ro alone mcp-abap://guide/usecase/support/dump-analysis':
    'c4df9ce1231f1463f6a422c1e0944046931eb8af998b8fb3f8126d209f82c66b',
  'tiny library mcp-abap://guide/index':
    '3f14a4ded54ada4033bbcfa608870a076e391d03f5c444db7d32b6c223d132bf',
  'tiny library mcp-abap://guide/scripts':
    '2db034aec0f92fb6e73604617580f57d1bb0da1a98952cac977b90a192a7c6ce',
  'tiny library mcp-abap://guide/tool-search':
    '729f79b911ec9bdb556e37d0cbd90d3d44e47df478900a68e1a6e199f29ab15e',
  'tiny library mcp-abap://guide/tools/class-interface':
    'cdfed8b595aed8bae85e972f107c29106d6973482111a1fdabb7dd592ab24213',
  'tiny library mcp-abap://guide/tools/program-include':
    '320d020a1644c4e0e0a4efefccf87c6c41dd678ce5ef22b56876874623b1c75a',
  'tiny library mcp-abap://guide/tools/function':
    'd311238e07d504cce59fc9a9c0bccfbe8bbfec7f39fb2b8384c404b6b49f5fda',
  'tiny library mcp-abap://guide/tools/cds':
    '5882b51abae25f273bd06a43059e6b07142543f1e3853ae095b990ee532ef8bb',
  'tiny library mcp-abap://guide/tools/ddic':
    'df2cdc1f835dd81b270e7ee25e943ba26a7811506fa796fcb7044cb2bc370419',
  'tiny library mcp-abap://guide/tools/rap':
    'd0c9eafa3a31dcf10612400a4502563df8b37099b13d62660c955c852b9ead72',
  'tiny library mcp-abap://guide/tools/package':
    '315c7ac5a5c63f316b1b8049504d2d64cb7c5f7fb07c17063da2b40001905ff5',
  'tiny library mcp-abap://guide/tools/transport':
    'a2e5cefb56a7953b0533a1324b0d5ec64ed86eb4b1a98487d2bfbe5b68857095',
  'tiny library mcp-abap://guide/tools/search':
    '8c6ad6d036dce76eb6b7f9791a8d639b2afa3046c46d41618020c9f714fd1b0d',
  'tiny library mcp-abap://guide/tools/debugger':
    'e7ae2d7524087684a403440f7c223cd5dbf208e1cb2dc8471bfa29dd7006801d',
  'tiny library mcp-abap://guide/tools/runtime-trace':
    'de1500bbeeb521fb11196504ce59cb9cce57d252ee8a46113d4fea64e914f1a6',
  'tiny library mcp-abap://guide/tools/scripts-resources':
    '48e2e6ef15e69cb4ecded12f79d06fdfd18ed0133985d65dda0476f2d89a2404',
  'tiny library mcp-abap://guide/usecase/analytics/explain-report':
    'e2628fd714f44655bc84e289fe4b46389dd01b187cc58eac9773dad333af897a',
  'tiny library mcp-abap://guide/usecase/analytics/change-impact':
    'f46392af38806de3ef8e940649ae0dffda9ea78ab2ab8a31e8f8f202d97d886d',
  'tiny library mcp-abap://guide/usecase/analytics/find-usages':
    'fcc20fa912ad79501d08f103f35720d7c2fe7cd40061efc8b7654b9f27eb1f62',
  'tiny library mcp-abap://guide/usecase/analytics/document-development':
    '49dfcc5cff1e2d29f019952dc607eb64ab439c40bf8101492cd31bbb969e8136',
  'tiny library mcp-abap://guide/usecase/development/change-activate':
    '73ca6f107b2bccc96466b4154d3b3610908e1567d1d4253cea60f1a8991e25c5',
  'tiny library mcp-abap://guide/usecase/development/create-rap':
    '0d4c47514627fb0a29629d2aa032bc918c5390852899927bca16cb5ed403391f',
  'tiny library mcp-abap://guide/usecase/development/run-class-or-fm':
    'ebe3140cb7451a0fd91d12dfdad2e7b38c58b1b933573cf4eaa4752ac5ab1a20',
  'tiny library mcp-abap://guide/usecase/support/debug':
    '5e25beacebea43f4e0bd8dee4553f599def5868ae5a31d931c67bffbc0f88c14',
  'tiny library mcp-abap://guide/usecase/support/dump-analysis':
    '5081beeef6ce98fc9c1b55c2158d74dc00b61ae76881ef782ef22a2dcb2f6bac',
  'tiny library mcp-abap://guide/usecase/support/trace-profile':
    'dc803e05f92a63da566a721c50070d9c0f22fea51b7a333accac1138a041a2ea',
  'tiny library mcp-abap://guide/workaround/helper-class':
    'd2c3a94fe9eafc14fd565dc9ce27bbca348c858953aeb5c1d7ccf37538f1f306',
  'tiny library mcp-abap://guide/workaround/run-sequence':
    'c0e47b5210143245315336501305d6162dd62a3c7834afb7545445a9670928d6',
  'tiny library mcp-abap://guide/workaround/customizing':
    '24d093cb5625f41fb51883c6ef27b7c669650b7c729cd926dfe72943a0335634',
  'tiny library mcp-abap://guide/workaround/logs':
    '7159a5116fbaab24de9c369a701a821bb69ca9e046d0517fcfa3681c5ad5a805',
  'tiny library mcp-abap://guide/workaround/texts':
    '27d2551267afb2a541353a17a8bf05ed4099e82854cf4bfbff35ce2070857161',
  'tiny library mcp-abap://guide/workaround/field-catalog':
    '842c635161051678c2b5e08eeca7f0d74186b6a4e0d6c25da879467c6a7e01ee',
  'tiny library mcp-abap://guide/workaround/transport-keys':
    'd1994be9df5b88dbccb1d13883d82ef702669cafc909fae2cedc5423c2616289',
  'tiny library mcp-abap://guide/workaround/version-history':
    '41f010aa8c87a15ad0342677d2610f441980682ba8c10d16787a632f98f49254',
  'tiny library mcp-abap://guide/workaround/class-enhancement':
    '2be1d430930a8460c461d0e427000ed6503f2968e1b36d49884bf6538c95b78b',
  'tiny library mcp-abap://guide/tool/GetPackageContents':
    '818acaaaae67123e891f5c0a4906d28af833e4c3fa5e6b7c183510250280d62f',
  'tiny library mcp-abap://guide/tool/GetInclude':
    '843c775fc49c520716e66d4a3a44a123d551873ccb101d97ddef55e5e78e7cb3',
  'tiny library mcp-abap://guide/tool/GetIncludesList':
    'd5f405d55256564cccd4bc08f1b75a8a4116b15ac07441ade75f455cf14ae089',
  'tiny library mcp-abap://guide/tool/GetMainPrograms':
    '8077563085586fc2c3cc6e36f2a0665b732dbb31b5a9b621e35e3c1d7ef646a0',
  'tiny library mcp-abap://guide/tool/GetTypeGroup':
    'f8fbca9e191f17df5eeaed2f921e659fd89a0ecb478cae3d42f0d4798168564d',
  'tiny library mcp-abap://guide/tool/GetEnhancements':
    'f47edc78d5d368d597ed077313256c1e8fb9e3134dbe58aae0adcc3e2808d8af',
  'tiny library mcp-abap://guide/tool/GetEnhancementSpot':
    '595d66704567dc1f42014b8846e44baf85f0036420d18d41195614d681f3c16b',
  'tiny library mcp-abap://guide/tool/GetEnhancementImpl':
    '6c6ed65b4ea3f8e82185788d90317242e72632c89283de20e5d79c142c61d473',
  'tiny library mcp-abap://guide/tool/GetTransport':
    'e5a541b10408a69b98bf4f21764c4b0f54b014e160440a398aa31ffaa0a2cb24',
  'tiny library mcp-abap://guide/tool/ListTransports':
    'b9ee2cf6324e8ba68c82e614e373395e8c5010410a25e14ebf137c823b0c20ef',
  'tiny library mcp-abap://guide/tool/ReadTransportObjects':
    '80dabdbdd2acaeca2a3d67c59f3e2083f2042a533b1be49c5dd76eac531d0cd8',
  'tiny library mcp-abap://guide/tool/ReadTransportActionLog':
    'a6740d825f3cf1132cd6a4c63266902cc3d187ee532a7d10d0bf757366a121a8',
  'tiny library mcp-abap://guide/tool/GetStructuresList':
    '6b2f5e90afc8e62195e91d42c24c63c291dea4a1af517b7e41a124b7b17907d3',
  'tiny library mcp-abap://guide/tool/GetObjectVersions':
    '898920ed556ef39f60cba4c02516fb7bc339a931f1aa81a2011768ca0a17d640',
  'tiny library mcp-abap://guide/tool/GetObjectDraft':
    '53e06491dbf34ea639ac4d2bc6388e196405956fa4c72367ce714d42713f416e',
  'tiny library mcp-abap://guide/tool/GetObjectVersionSource':
    'b86b25005ae6fda0e89bed09190bcde6cbf8fbcb3a73f40494e2cb45b919f7ad',
  'tiny library mcp-abap://guide/tool/GetObjectVersionDiff':
    'cbda13a9f5cf1cce9ed19c653671b21690cc76d1a967c9027eddbb5be2a0f3cb',
  'tiny library mcp-abap://guide/tool/ListFunctionGroupIncludes':
    'dc0f31c3c3975d2507a016eca4e0833da8574aa19b312e84fb0aab5fc77ac504',
  'tiny library mcp-abap://guide/tool/ListFunctionModules':
    '326fe104216deef260f3e4312d3bb978ad762a9c5d876feafbe0dad1995a5e2f',
  'tiny library mcp-abap://guide/tool/GetTableSettings':
    '1f6f9eea317c2ddc1f418e1f166f707446b1e42fa2b30cbf5671b899f47fa87a',
  'tiny library mcp-abap://guide/tool/GetDdicFields':
    'b8d758d02929f08d2d12c68bc134a158aa3d9aeb5c63a0ee033b9fb627ed2020',
  'tiny library mcp-abap://guide/tool/GetTextElements':
    'a9dc83b450195f4e04949d7857e5e8b97ce05b1f4d161a2517a279b1731af6e0',
  'tiny library mcp-abap://guide/tool/GetFunctionInclude':
    '55cb82c3446caa8ddf895cbfa547867ad9c415658a934e310ffaee9d288cafff',
  'tiny library mcp-abap://guide/tool/GetServiceBindingPreviewUrl':
    '6ee04e106331c6bfe4ff69a76399db537d482e3ce8596f78f0c460e895ece81a',
  'tiny library mcp-abap://guide/tool/GetTypeInfo':
    '6a767a5d44f29b1ed77ceade5d0ec788b250e0e872d3454ea20c697c3ad7ddc2',
  'tiny library mcp-abap://guide/tool/GetTransaction':
    'ee54efad786e439d0863af00a30b1d37854524085990473875af290fc55d280a',
  'tiny library mcp-abap://guide/tool/RuntimeListProfilerTraceFiles':
    'f06bc46731fdd74318bea63995ac31569db945686e65ceb42f3fa10de1b877a4',
  'tiny library mcp-abap://guide/tool/RuntimeGetProfilerTraceData':
    '9b21bacad885bd16185a0d9586c04ac14e3e998dfa5d4fbdf5be0d3f5b4b3a81',
  'tiny library mcp-abap://guide/tool/RuntimeGetDumpById':
    '501d16a896db79e5d8771959936789e18bce571ac4a00ad9ecc09f964bd45b3b',
  'tiny library mcp-abap://guide/tool/RunATC':
    '81967feaa10a66036e3a284d3b51677a0dd769cb971a0b53f5c04d97a73427bf',
  'tiny library mcp-abap://guide/tool/GetATCRunStatus':
    'b8025ae648fb8859ed6f8f466630c99f12d18694797703a6ca6a7ebcc0c6086b',
  'tiny library mcp-abap://guide/tool/GetATCFindings':
    'dce3eb9066286ba952f7618ad9c3a086dc30beb2bf73b44e5c1abc22d0f26f0c',
  'tiny library mcp-abap://guide/tool/ListATCResults':
    'c2c10c420f2cf5af9956c858efd33960e6d29c064fb6336ef097c4c31fff6405',
  'tiny library mcp-abap://guide/tool/GetATCResult':
    '942675dcf4c632a552ac8501ccdf30dc45fa3f298b1759d0daf47e1c5836c657',
  'tiny library mcp-abap://guide/tool/RuntimeAnalyzeProfilerTrace':
    '7ff05862b4066c83605c63723edde1c970fc196db42b92f53c7ab9a1d59b9f44',
  'tiny library mcp-abap://guide/tool/RuntimeListFeeds':
    'c1114a511a039f262814ca6d992638bb377d34ee074367af650d475b7ed44270',
  'tiny library mcp-abap://guide/tool/GetAbapKeywordDocumentation':
    'f8f06e809b0074c29cceeecf247bd452381fce4acde10c00bf6052249f77d87e',
  'tiny library mcp-abap://guide/tool/RuntimeListSystemMessages':
    'a0a23920de409125be481d186326cdeedb3547ce44926b6363126a342439534f',
  'tiny library mcp-abap://guide/tool/RuntimeGetGatewayErrorLog':
    'fefc92b5bda6535b7e4aa0b95d44960da75e96c8804a0273692e22d720489086',
  'tiny library mcp-abap://guide/tool/GetWhereUsed':
    '8e6d0d35184d5db98fa1ee4c24921f1a8d8d843d9ed8037e182335ad7a892a89',
  'tiny library mcp-abap://guide/tool/GetObjectInfo':
    'b80841ab3176a376fbf1438a8ca93894e171302dbfb765226f6d360ac7ceeb72',
  'tiny library mcp-abap://guide/tool/GetInactiveObjects':
    'de0e1150995fa60bcc695dba56067f26944e0f89074179e13d137b974b03dfc1',
  'tiny library mcp-abap://guide/tool/GetAdtTypes':
    '7aa8e48599af6de13d25510ff61996e7c750772728ff69b89c736723433cfea5',
  'tiny library mcp-abap://guide/tool/GetObjectStructure':
    'd0d72582af65d8be9495ee594a62ea9ea03faafbc872189637e29b7fefcff23e',
  'tiny library mcp-abap://guide/tool/GetObjectOutline':
    '0da415097e95c5e0b5dd5b6db85697109e84a6d35098d0d2cdc8967cea6b9b8a',
  'tiny library mcp-abap://guide/tool/GetSourcePart':
    '33264477dbabe47af60812a8a5fdf4d34a5a387c63db600272830261c9a1f3f1',
  'tiny library mcp-abap://guide/tool/GetObjectNodeFromCache':
    'd25cdc3ed7c9d55d948260b1f7f62a365b4d1603f3f03a0fb92cfa4e2f594a81',
  'tiny library mcp-abap://guide/tool/DescribeByList':
    '4c165b9f0c1dc9d492353173bcd26cc8eea7c7c7c6a188825db7840d1b1f9905',
  'tiny library mcp-abap://guide/tool/GetPackageTree':
    'f31f7a085321fa057b3cf311bd59ebda35ece20e911adf9e2d9af993743dd2e3',
  'tiny library mcp-abap://guide/tool/GetTableContents':
    '0e1e2759118eb97459ee894cb64bfacabfa501c3d19739bd090963334e39f6aa',
  'tiny library mcp-abap://guide/tool/GetSqlQuery':
    '2a7f90ed183c635a522b42314ccb9da811834c20bbf152f1f4c39f8eb534059f',
  'tiny library mcp-abap://guide/tool/RuntimeCreateProfilerTraceParameters':
    '41b46a302cf012524b285a0b635df26572837ef62a40f329bbf523851f0e5aa3',
  'tiny library mcp-abap://guide/tool/RuntimeRunClass':
    'abf3c44e90b129e2a084550e5091350541ce732a26c5c77729827aee9cad5d42',
  'tiny library mcp-abap://guide/tool/RuntimeRunProgram':
    '531ccb0a89883b2a8979fec2807612e0fc75db001a837453dd4e5cbf0cbe83f9',
  'tiny library mcp-abap://guide/tool/ActivateObjects':
    'ae95facd0c096f3c02f791670332a459b44d09ead99b01c4ba076d3a70d69150',
  'tiny library mcp-abap://guide/tool/ActivateDomain':
    'c303174474189cff222bb55a467266c5922b2a05c66c507a8c37006021190f3f',
  'tiny library mcp-abap://guide/tool/ActivateTableType':
    '8e56e5407728ae97cfee4830cb23c5ba3623059869cb64f7de1b0930333dbc64',
  'tiny library mcp-abap://guide/tool/ActivateDataElement':
    'be68cedf40c013fb9f2f2da55722e2e2141a35fd574ac695187bcfeaf12e8d8e',
  'tiny library mcp-abap://guide/tool/ActivateTable':
    'e6d1878f28fb9ac08369b2cf64537a5327de8b24a3385b7e53355a1a80923911',
  'tiny library mcp-abap://guide/tool/ActivateStructure':
    '8e97011c668c873c5b40178a04e626d978b9143ad4fccfe002167d522ce6f57b',
  'tiny library mcp-abap://guide/tool/ActivateDdl':
    '6efa3667c9ae470be53b62cb7f2863201b6b10fa888a9f5a409aeeaf2f57857c',
  'tiny library mcp-abap://guide/tool/ActivateClass':
    '98a4621f105871613b705cf881b31a6f4119a0462f51a16ab749cfe1a6c90d9a',
  'tiny library mcp-abap://guide/tool/ActivateInterface':
    '9647932cb83f5bfa4cfe9643e134b8808b7ed77da2d1c366baf973afe1aa31ae',
  'tiny library mcp-abap://guide/tool/ActivateProgram':
    'b6b482ac48606ea11a6ba2ea471608788967ea42aaedbc4b3625418bcb0d2a0a',
  'tiny library mcp-abap://guide/tool/ActivateInclude':
    '9aa6ba0d76808ace81021dea1956a703c080d9b818bca60268139aa40c68d826',
  'tiny library mcp-abap://guide/tool/ActivateTypeGroup':
    '6e22a8787d8edb2a009a0ec8f51c65c03aa9a978da2237da133c7d74da994ea5',
  'tiny library mcp-abap://guide/tool/ActivateFunctionModule':
    'b128941087653ae1e887f1d11da683cc64adc532680d635a231bdd0964585e4c',
  'tiny library mcp-abap://guide/tool/ActivateFunctionGroup':
    'adeae571bc65b2571af1fee46f643d78b476d49d6c4ec79cb4481638ceaac5e8',
  'tiny library mcp-abap://guide/tool/ActivateBehaviorDefinition':
    '56647ad82eaa83159e27fd475a14027b8a78f8268536ceafe40257a215f47c75',
  'tiny library mcp-abap://guide/tool/ActivateMetadataExtension':
    '545f5de24ff61b049c8c47c577eae67e4fd74e64ac8be3ffc24a77a02d14cfb0',
  'tiny library mcp-abap://guide/tool/ActivateServiceDefinition':
    '7051e1f757ce36a780cb0fd5476957ce04a85de91cdce25381cf169e7e193b4e',
  'tiny library mcp-abap://guide/tool/ActivateServiceBinding':
    '3a5dc23d00c53ca5ffb93d259787cd419da7348880679a9be8970d9a138410bb',
  'tiny library mcp-abap://guide/tool/CreatePackage':
    'ea2d2987fce33cff0234a74cc0df5ad38293d9e6b671767e8b16712aa7930742',
  'tiny library mcp-abap://guide/tool/UpdatePackage':
    '4e3179b67aafd160b0fdd8eca2cb3ca8c12bd667fbd5cdb940771ef462029950',
  'tiny library mcp-abap://guide/tool/DeletePackage':
    'c1b3251515e2788147b398b4603d5b5f2e70e8240bdd69778a1bc04e8bfe5501',
  'tiny library mcp-abap://guide/tool/GetPackage':
    '2d70ffc884225f5e663951dc56073d1742fd15ef53a2d0d724174ca46e79397c',
  'tiny library mcp-abap://guide/tool/CreateDomain':
    '1204df96e4fae6decb3166dccc2198a5c05fc9d0b98308cc4ae0b169c5bb4e84',
  'tiny library mcp-abap://guide/tool/GetDomain':
    'b1a8f3cf957598cde10a7572ec5195bdfaef081d5cbfb51109ee56483fcac66d',
  'tiny library mcp-abap://guide/tool/GetTableType':
    'f70280ae26d8952f91dc1a409d188b02bae7fad56b49a5848bb194707f6f7801',
  'tiny library mcp-abap://guide/tool/CreateTableType':
    'c533434ac31a8670d6b93e7ec836e9a07adb9889ce6fc8d7d02c7a8361b402e5',
  'tiny library mcp-abap://guide/tool/UpdateTableType':
    '4befb344cb1f6936728486ed0af0545a534d38bf6eccc3517ae8b5f9fedf2d30',
  'tiny library mcp-abap://guide/tool/DeleteTableType':
    '40acc33779372d4c81eb45dbecab55241745bd4e38504c62c5e1181acad6551e',
  'tiny library mcp-abap://guide/tool/CheckTableType':
    '203d72779d71062ad60ca8949de3a1a24dd79f8db1367630437a2fb43fcd37ca',
  'tiny library mcp-abap://guide/tool/UpdateDomain':
    'c3b3518c7a2367a96a5629472eac29da7e612604138c18b068cc667eef96d5c8',
  'tiny library mcp-abap://guide/tool/DeleteDomain':
    'f651e8a49e5eef5f65423ae8ea09db2fb00a8e881b1fce32932ccddd25554a00',
  'tiny library mcp-abap://guide/tool/GetMessageClass':
    'c00044f288e909630fac4c6c398f8d18df15ac415275be68c849ee46e7eb2a0e',
  'tiny library mcp-abap://guide/tool/CreateMessageClass':
    'b4f2dc90973bda1427ec56bec01744b1293f62dd674554ee01c87ad5e035f5b6',
  'tiny library mcp-abap://guide/tool/UpdateMessageClass':
    '090126daaa7f0dc7e602ca13c22525ddc04c34cc89ed63b8a7d9525936591668',
  'tiny library mcp-abap://guide/tool/DeleteMessageClass':
    '93f36e006343674521219e50b19ee96f34ec5dc8ece84cf5445ea2d8b859e66d',
  'tiny library mcp-abap://guide/tool/GetMessageClassMessage':
    'b2115a9ff5a6a8894c5874e9bb6c2ecdae9076ecd64497ca7d78076ed5579210',
  'tiny library mcp-abap://guide/tool/CreateMessageClassMessage':
    '3307c2e0ffbdf068f092907d4e2a8373e30327834a5f0d8ca17a58d514c7bc78',
  'tiny library mcp-abap://guide/tool/UpdateMessageClassMessage':
    'f13988a6b9a3d2adf40d6440505112aa03710f51933864eefd4ad554eadca8d2',
  'tiny library mcp-abap://guide/tool/DeleteMessageClassMessage':
    'f419496bef28efa5254dd0056ab00c3dc8260a371cf38b80c24f37068f8c2ad1',
  'tiny library mcp-abap://guide/tool/CreateDataElement':
    'cbb2fafe5be600b0f7188b10174e66b08fdb80ba6f1d6009208165decd06f154',
  'tiny library mcp-abap://guide/tool/GetDataElement':
    '71b786c44d609f2dad79f3ff5da2a0fb20dca13c245a1ae19a260c912a9b39e1',
  'tiny library mcp-abap://guide/tool/UpdateDataElement':
    '8a55c61489c69d0209b3efcf5924486bed9d3ba9e7be46449e19e11c00b538e7',
  'tiny library mcp-abap://guide/tool/DeleteDataElement':
    '93967a6f284a37b502063498e842c3b84a3edbb5835882ed43a9ab99ee56dcc1',
  'tiny library mcp-abap://guide/tool/CreateTransport':
    'c73618f83f60040847c3ff9f117f826ee90aa519b18b018dd68202a0fe6cbea4',
  'tiny library mcp-abap://guide/tool/CreateTransportTask':
    '27cbff8ab92f0da8fed1b13831ad7cb2a82c3c51332ccdf2b9838213ec58f430',
  'tiny library mcp-abap://guide/tool/RemoveTransportObject':
    '7f4fdc95cb930e2f3f1764d82d716fa28bed880002ae25ae7670143435acf188',
  'tiny library mcp-abap://guide/tool/SortAndCompressTransportTask':
    'd0317e9b2f3d1ce54f75ec73deaba7c22c9a4418b22b886997d335f4f43182c0',
  'tiny library mcp-abap://guide/tool/MoveTransportObjects':
    'ca29755cfaa11086a201f94272645b1dd3027e3c5ac7cae907d52d733cc5c4dd',
  'tiny library mcp-abap://guide/tool/AddTransportObject':
    '4b85cee3b84ab34ded6bce9ae1f3c66087e232bf77e6d549c944d773850063ca',
  'tiny library mcp-abap://guide/tool/CreateTable':
    '1aed12fcaa519d22d9e6c900f011eaa0c1ef3c58bd50e4526803a39e8987b391',
  'tiny library mcp-abap://guide/tool/GetTable':
    'fb20868fd3b3ad2ff3c3790085b9c196a42d3efc39be0e5f6cceeca877f54def',
  'tiny library mcp-abap://guide/tool/UpdateTable':
    'c48d2387e0d0700f6cf6a2c25a686928c490e1f0a5f4a8d75ca32a879a9645d4',
  'tiny library mcp-abap://guide/tool/UpdateTableSettings':
    '596ecbf411c2889eae8d3e83dbc56d531986c768dddadd46e15f74c3d58f6d54',
  'tiny library mcp-abap://guide/tool/UpdateTextElements':
    '0fede6d6752ab1455acb2c6c9f1ed732c70dd0ed4fd8c56e337df41c164dfc44',
  'tiny library mcp-abap://guide/tool/DeleteTable':
    '8f263543dd20965ee7e3438b321bfa02051021eee844176ea3158f0de8f745cd',
  'tiny library mcp-abap://guide/tool/CreateStructure':
    '3b25848a3f48220365a3bdf7f287abc0e99bded1584921b810651eab4c449a22',
  'tiny library mcp-abap://guide/tool/GetStructure':
    '0befdb0c57cd7ff45a35d248a6fb584f35a20ab539cc4c93615fbcfcc2b1a40c',
  'tiny library mcp-abap://guide/tool/UpdateStructure':
    '1a319cbf769e9056c922314c717f8bdda5662928c3b6e2fd7022d6e30110daf7',
  'tiny library mcp-abap://guide/tool/DeleteStructure':
    'e3180b56d0f9009069d8e86bf61e94050e5b022fd6c4178d6d255f82b4a825f4',
  'tiny library mcp-abap://guide/tool/CreateDdl':
    '03ebf454f91835233e11d7849d4ae4ba8c29934ef8b496162ebf9cafa1229d1d',
  'tiny library mcp-abap://guide/tool/GetDdl':
    '265850b037d4a7d6d9885d076ea5ce06944f36c4692471c9acbc889fd0d1407d',
  'tiny library mcp-abap://guide/tool/UpdateDdl':
    '91a056d477feba6879c151cded9309816a81ae5d1e6a1aa74e68a8248c3636d1',
  'tiny library mcp-abap://guide/tool/DeleteDdl':
    '2814b22c4e9cfcfb0896e1ac06199115a3e9d6b902253845e4869db0680a94ad',
  'tiny library mcp-abap://guide/tool/CreateServiceDefinition':
    '2e6842d5eaf6b9a7479023fd554dd60654a663296b5bb9cbd61841f9e378b10b',
  'tiny library mcp-abap://guide/tool/GetServiceDefinition':
    '9cb3bcab2cc42e20409aae00370504d7fda541a2e9083a76d5492096375aa859',
  'tiny library mcp-abap://guide/tool/UpdateServiceDefinition':
    '95da27ede4a5bf980efc40f2842329ebb0f2f63b4ea3a5667019132d5e53fa1a',
  'tiny library mcp-abap://guide/tool/DeleteServiceDefinition':
    '6c352eb7fe0c4bf1bed5da7363eaafdacf96de40628a9ffc4014ec035a34e25b',
  'tiny library mcp-abap://guide/tool/CreateServiceBinding':
    '3da74e8e80a64f9488cd8b84781cb736ec156b0eca9ba5590bb821ca22c77dcf',
  'tiny library mcp-abap://guide/tool/ListServiceBindingTypes':
    '7970bacfbd2ea3da076c1c536d013425447681ee0dd55a89818e5996c039c1b1',
  'tiny library mcp-abap://guide/tool/GetServiceBinding':
    '006975d18a499434c7e5a1aff57e88fd08531d263a49050f15b8f4562fb249a0',
  'tiny library mcp-abap://guide/tool/UpdateServiceBinding':
    '81fcba308d3ff9b714893edfaab45f50513e5167f85419d8a414c28176b3e2ae',
  'tiny library mcp-abap://guide/tool/ValidateServiceBinding':
    'b36a1775baac3eaab4950fb73216b1eb39f0c20819c36eaef04a154a9ef356be',
  'tiny library mcp-abap://guide/tool/DeleteServiceBinding':
    '1983ba7766f10608115327e2ffee5a9057495b0aa74b078e7ff99f7b8c7cc0ea',
  'tiny library mcp-abap://guide/tool/GetClass':
    '9a6235d2a1233361212100100c5076f425a1c47813f2e93a53c26f3b66f36014',
  'tiny library mcp-abap://guide/tool/CreateClass':
    '9389a8352acc50c6b5190beee4c6d6166b0e8d6e461df216e2ace8fadc82b6a0',
  'tiny library mcp-abap://guide/tool/UpdateClass':
    '113faba9dab5181d2dca44f8497f2e2fe88cd15c1c67371b2f19fb6f4b5e464d',
  'tiny library mcp-abap://guide/tool/DeleteClass':
    '182389067823735840f73302d4d9a38ddf8e2c05fe33aeb7019c306ca57bac31',
  'tiny library mcp-abap://guide/tool/CreateUnitTest':
    '7faba3cc23b4dc5fe393c7ae819861216f59d7ceee945e9693b283e29f24a166',
  'tiny library mcp-abap://guide/tool/RunUnitTest':
    '13747b8150935c028957b023ad2694819476a0192333ec8c2a065660a0234f48',
  'tiny library mcp-abap://guide/tool/GetUnitTestResult':
    '29b5139da8e17e972411d50dfd0cb056cd181e5df595098958588c74fdb76023',
  'tiny library mcp-abap://guide/tool/UpdateUnitTest':
    '97411aa0052abcc46f0bb61566efed9470cb82d338037de0afbb4cd286755414',
  'tiny library mcp-abap://guide/tool/DeleteUnitTest':
    'f888d8c40532b7a6935c73b34a3e766e6861e31a601c60298cca4aa265b9a4d8',
  'tiny library mcp-abap://guide/tool/CreateCdsUnitTest':
    'd3fc66b4b3fc7334fc7d2fff6de68eeea4439210f0ac8521c3f4a6945f51b150',
  'tiny library mcp-abap://guide/tool/UpdateCdsUnitTest':
    '2b0e73fd8d6b59ece508cee499484f5ee54476de097d909af8f317509c1208a6',
  'tiny library mcp-abap://guide/tool/DeleteCdsUnitTest':
    '17a71ecdfcd55d2ab87adb974b70388cba02fa66d036b7e41ec14bb32c25caba',
  'tiny library mcp-abap://guide/tool/RunCdsUnitTest':
    'cc0f9915b7ee2c870ff2d4facbdfaf66ddae335187c8deac7813215a77398f4e',
  'tiny library mcp-abap://guide/tool/CreateProgramUnitTest':
    '09eb7c26b74fa4aacb651bc31c2c85ceccc7d5a481e2dfeb80bdda109041d0da',
  'tiny library mcp-abap://guide/tool/UpdateProgramUnitTest':
    '231eaa848fa4354d283069dc518de0c435dba433d460629c3f18aa83a30a4d49',
  'tiny library mcp-abap://guide/tool/RunProgramUnitTest':
    '8f2ff09447f14692f1ccebae2e3ca9aa4357ea8fea5a4f8e915db8548dd4ebae',
  'tiny library mcp-abap://guide/tool/CreateFunctionGroupUnitTest':
    'd20ba5a313efec082153b8c592100707571ebc8585da2ea8f8e4cd4f2c03b7db',
  'tiny library mcp-abap://guide/tool/UpdateFunctionGroupUnitTest':
    '04ba49d4919cb95c2619d62adbe8d1321e223c4b4384c524a81b7175b898a03f',
  'tiny library mcp-abap://guide/tool/RunFunctionGroupUnitTest':
    'c206ade1cda217059af113f6c3f1c8a67e8833a1cadd44b1235b07c6c776b7c4',
  'tiny library mcp-abap://guide/tool/RunFunctionModuleUnitTest':
    'e0df612ec5ec5d061763ca9391493e64d2e0393e92a762e25afe7ebddacabfc9',
  'tiny library mcp-abap://guide/tool/RunAbapUnit':
    'c5770788c9a8d11a5b79211dc5bedc0085e1fac7636187e11d6616907f2d1962',
  'tiny library mcp-abap://guide/tool/GetLocalTestClass':
    '293ce03ec60e0ad48412a62ad066f8dcd3627f439f11ba8bf460e1b35f271aa5',
  'tiny library mcp-abap://guide/tool/UpdateLocalTestClass':
    '653ccfd913d2ff351784fc0ae154e5811c2f57f94ed199dd3f847f1fd8be5c7f',
  'tiny library mcp-abap://guide/tool/DeleteLocalTestClass':
    'df18f9935d4794008ec267e938695a3db6ec6f9cd0b8fe480dad5ba767b74d54',
  'tiny library mcp-abap://guide/tool/GetLocalTypes':
    '0a4638c0939c2ea9edb17c000b1955249b146914e77fed0a22edc55e0c597ade',
  'tiny library mcp-abap://guide/tool/UpdateLocalTypes':
    '73644dc0ac9f3293b0bd83cbe08bfcc916d13f57ab610470bf549886542de406',
  'tiny library mcp-abap://guide/tool/DeleteLocalTypes':
    '262c1ba7a7b5fcaf702db3d2accb841be6e1239521e0bb1754f6e654b595de12',
  'tiny library mcp-abap://guide/tool/GetLocalDefinitions':
    '5e93423ab0e3ee9690f08e8950a0a51838af0069a36b27236ee011d4b8a4513b',
  'tiny library mcp-abap://guide/tool/UpdateLocalDefinitions':
    'c7b90bfaf8b2b96ac64b72691977f4ddd37f7f24dab39538bc096a905571b0ac',
  'tiny library mcp-abap://guide/tool/DeleteLocalDefinitions':
    '06b6003094dc3d5b09fcacff3762936966d8e0df32e8a39f694c9f52bc47a1bc',
  'tiny library mcp-abap://guide/tool/GetLocalMacros':
    '3e819809a6a75f0e54e37801db969fc9641bf10cbf0ce350433f94f947f1ebfa',
  'tiny library mcp-abap://guide/tool/UpdateLocalMacros':
    '071646e681fea59f365f7de32f6b85f5120aa0f9a2f6af7041f5d6dee68a2cbc',
  'tiny library mcp-abap://guide/tool/DeleteLocalMacros':
    '9fb0f881071632ce3cf13fc62a8262752ffe1b71f748828588196b6fc8159e3e',
  'tiny library mcp-abap://guide/tool/CreateInclude':
    'b41a730e863f1290a93cd331ce7d9485692fae8a958c34aaf605fa5480e2492f',
  'tiny library mcp-abap://guide/tool/UpdateInclude':
    '4b4c5c7ebd89dcbc755345e4a7f16809e5655cde16e9b756477bedc588af7776',
  'tiny library mcp-abap://guide/tool/UpdateIncludeMetadata':
    '92d22c9ac89a07c92c633056dd2f6d2f6759cd412caa382848a52038aab39609',
  'tiny library mcp-abap://guide/tool/UpdateSourcePart':
    '0d5b8fc0bf0dbb475062b135a74f23b19582b858e5b5a07dfdf22771d538efe9',
  'tiny library mcp-abap://guide/tool/DeleteInclude':
    '2b4b93f2633c7ae562ac7c3ca742bfc012509009e1c1983f1f029314469c4db3',
  'tiny library mcp-abap://guide/tool/CreateTypeGroup':
    'd634f2601180ad818e928ded718e7b5b6462de0a9ffc3c9e4df1a0cb88d29518',
  'tiny library mcp-abap://guide/tool/UpdateTypeGroup':
    'a75c96c14928a0b61ed1642a7ee555723fecfa3db4975a86c1e95ecc40a6c44b',
  'tiny library mcp-abap://guide/tool/DeleteTypeGroup':
    'f0b3bbe690818f797d8cb2383437ed80cdb0c83a89c7ee8a7cc5bf1b068ff2dd',
  'tiny library mcp-abap://guide/tool/CreateProgram':
    'f88be422d51d0222ea1cb09593bcf9b0285913691be1404d1aa3c219325b0990',
  'tiny library mcp-abap://guide/tool/GetProgram':
    'b8832061b53cfa6b5c16ca9151c9383486e11752b9f1694c8551509ed611b444',
  'tiny library mcp-abap://guide/tool/UpdateProgram':
    'b234f9fe17dd33f10caea8b5b5144faf837f1fc2e41dc8fa692852d99f6dfda0',
  'tiny library mcp-abap://guide/tool/DeleteProgram':
    'ab1d3e68e9cdacf3d8e2aba96da04fa6f25b5e036acea987b5436397d7c8ac49',
  'tiny library mcp-abap://guide/tool/CreateInterface':
    '696a5553ccb4e41c773a42887a4f827df460557c17614181255755a7f35e208b',
  'tiny library mcp-abap://guide/tool/GetInterface':
    '8a0d1e1553186db41b75f97160442993e5cc523965ecf1a882439c15c9e0c3e0',
  'tiny library mcp-abap://guide/tool/UpdateInterface':
    '0f9dd2424ae699a1bdabf096a430fd24d86709b417d09e5d611fbab1d238a6c6',
  'tiny library mcp-abap://guide/tool/DeleteInterface':
    'a5fb089b39e6e97a8cbd0b80d32088a208d01951980930e75734c7fb133bb354',
  'tiny library mcp-abap://guide/tool/CreateFunctionGroup':
    '937ec74f55f6be36c4186e3814bc4e2051b4d3af031163b54f2278e73b662f0d',
  'tiny library mcp-abap://guide/tool/GetFunctionGroup':
    'd8978b3b9129bddd1a5a45a62ae0db7a6007fbdca03fc6b136b29558a64ee784',
  'tiny library mcp-abap://guide/tool/UpdateFunctionGroup':
    '78bbe11744a869630843361521ff06005c758fc7d23bd1092984d0cf5dfbbb32',
  'tiny library mcp-abap://guide/tool/DeleteFunctionGroup':
    '036baec055ca309fe36006a82bb1a1ede36c8e1dc630feed8f9f8c64ec661535',
  'tiny library mcp-abap://guide/tool/CreateFunctionModule':
    'a57821e18644379db45714e0ac0b68e3e0ef4f43ffe4f907a41729b976b51608',
  'tiny library mcp-abap://guide/tool/GetFunctionModule':
    'dca7913afb5869e1ac8f8a586cb9da92164b3e3ab963c4a9c9ba90a4fcc06177',
  'tiny library mcp-abap://guide/tool/UpdateFunctionModule':
    '9809344be887c8fcf289ebbb7eac55a22758f6dce479b3e0870738e7f29c2885',
  'tiny library mcp-abap://guide/tool/DeleteFunctionModule':
    '83501a868aa236e5197f7faa0d0d1a515cd281e3d9d5a7a49ae8fb33cf7fb93a',
  'tiny library mcp-abap://guide/tool/CreateFunctionInclude':
    '50a4f15ac2af66b07e7d42c0dc74fc087018419f450759ef797915246b09004a',
  'tiny library mcp-abap://guide/tool/UpdateFunctionInclude':
    'adabdda9abc29bd219de2f0b444ce066a15496a15437db594accfacfd137a3fa',
  'tiny library mcp-abap://guide/tool/DeleteFunctionInclude':
    '99026d491c1fe04d1d30e4c511ed8234e5290b18a62869a9af060d9b00186ac6',
  'tiny library mcp-abap://guide/tool/CreateBehaviorDefinition':
    '98a98d77746658ffe770451c0bae57fb015147de484f44944412255e21b7aebe',
  'tiny library mcp-abap://guide/tool/GetBehaviorDefinition':
    'cbf189c70065a28c5ba72e14b60e3e39105b2e1d7e012d20d1dcb78e6f1e74c0',
  'tiny library mcp-abap://guide/tool/UpdateBehaviorDefinition':
    '9f94f198f0340bb9fb75b94e3d4dbf90c904143fe4a35785346d8320835049e5',
  'tiny library mcp-abap://guide/tool/DeleteBehaviorDefinition':
    '26f89dc6f7693e1c3fca1f3f179ae2fe5b4ad326f49129d13d77d4896be5e615',
  'tiny library mcp-abap://guide/tool/CreateBehaviorImplementation':
    '3310a3698c454259a556e60ea84f1eb51bcce8c9063f9b50a0d94dd8fd62fa77',
  'tiny library mcp-abap://guide/tool/GetBehaviorImplementation':
    '85a9205eccda07e8bd4518ced588d020d8a03d76d4f6d980d391128002570304',
  'tiny library mcp-abap://guide/tool/UpdateBehaviorImplementation':
    '50de20caf377d36d9d7e6fc657c1ab9e6d9918bc6b3f080d0bde7d96d818b049',
  'tiny library mcp-abap://guide/tool/DeleteBehaviorImplementation':
    '191a2ca15e498c4a85d22c239d8e8f8ce1b2627d6e49d173a5ab4691b3b23c29',
  'tiny library mcp-abap://guide/tool/CreateMetadataExtension':
    'c72db08410f06f57c847cac6ed8fc24a6b38c811997587fc392df0d00dabb7cd',
  'tiny library mcp-abap://guide/tool/GetMetadataExtension':
    '96017fc9e0fd6abcd226bd4e7d8f7a4a57ade85d3345e6551e4b1f1e075a584b',
  'tiny library mcp-abap://guide/tool/UpdateMetadataExtension':
    'a0c1c5b8a12fe986c98bfb375c64ec0890157f550139d64c08a08d24acee746c',
  'tiny library mcp-abap://guide/tool/DeleteMetadataExtension':
    'd367480adbf8844cca58b1bd1695283854f456271c2b74965dfd4469baba9d29',
  'tiny library mcp-abap://guide/tool/CheckBehaviorDefinition':
    'd69cfefaf5db8abeacf81066a95afc67761767b8c9102cf8dccc607e1eb4d80f',
  'tiny library mcp-abap://guide/tool/CheckClass':
    '78e62622ea1a12783d2bd02c78168578b2b0ad92871eecec6cd615fe6770080c',
  'tiny library mcp-abap://guide/tool/CheckDataElement':
    'cdada196ec869e4487dc01f0a26bcf1c8927383990dcb00b275069501c146751',
  'tiny library mcp-abap://guide/tool/CheckDomain':
    'df3e431f23747dc8782bad0484bcd5c698a0ef56eeda754f64b301b22ee96ef7',
  'tiny library mcp-abap://guide/tool/CheckFunctionGroup':
    '848fb3ef13f275daad5b17d0ef54efc7bc1fda0a28518deecc0c257438967d26',
  'tiny library mcp-abap://guide/tool/CheckFunctionModule':
    '95dcad39f958d42f04145dfc3eec655eafaa79b891eb8bff51c460f6f5bf6d30',
  'tiny library mcp-abap://guide/tool/CheckInterface':
    'ff38956ca85dfc587c161e00b0e86c398fbe854290b816b1a4329d9100eadbd5',
  'tiny library mcp-abap://guide/tool/CheckMetadataExtension':
    'd079def726598dfb73a5629188e539800ab3dec01fe681a40dbfa509487dc5ef',
  'tiny library mcp-abap://guide/tool/CheckPackage':
    'fdd5740ba15bdea97beaef761aeb1203149c295bce16500b03e11f5c675ee580',
  'tiny library mcp-abap://guide/tool/CheckProgram':
    'df9e42d8a61bc9dab858cd59b8db935abbfd36c8fcc226f58069b7ddb22ce037',
  'tiny library mcp-abap://guide/tool/CheckStructure':
    '8b3b0ac695991ecff9061e4133a61fb220a3c2641a7bc1ee473fcbf72392edbf',
  'tiny library mcp-abap://guide/tool/CheckTable':
    'a453f243d45ef07ff0e6c4ede82b13b8657745d7c5a775cc6db224ef88064237',
  'tiny library mcp-abap://guide/tool/CheckDdl':
    '742317d77c4661e160b7c7dce21a2866db0b37a64a6fa38c4a321b05ff0300f4',
  'tiny library mcp-abap://guide/tool/GetClassVersions':
    'de34d0db2e8747fa272cbc4666633d8f05524e1573d6f08baf34ffc7b307c801',
  'tiny library mcp-abap://guide/tool/GetClassVersionSource':
    '2f82ba91f8e9df7467171fca91b1d36a686e018603dfa6d4c26836d5a4bad911',
  'tiny library mcp-abap://guide/tool/GetClassVersionDiff':
    'c6b13755bde527a0cc95555c15f8331a28e4e71a5a7a6c46b860990989a6c9da',
  'tiny library mcp-abap://guide/tool/GetProgramVersions':
    '0570750f76a76287ca66b4b65cda2bc9398e90e0511552a1f0e2017731210247',
  'tiny library mcp-abap://guide/tool/GetProgramVersionSource':
    'cbb73759cab4b625cc58ea22b08191dfd03489c94f9aae785d0a6fecc23839e5',
  'tiny library mcp-abap://guide/tool/GetProgramVersionDiff':
    '3827ce68b8bf69c0899bceea93de52c0f71f4e40b618411647f90b516f5b6753',
  'tiny library mcp-abap://guide/tool/GetInterfaceVersions':
    '736b2c3f5e085fcdf674d8d26b26870f40acc5b40375706d015a3fb26c86c90e',
  'tiny library mcp-abap://guide/tool/GetInterfaceVersionSource':
    '0b3020ee19ff3a1e91f13a9ff0522c3f9387c71c46d759b8649a3dd6e68a6469',
  'tiny library mcp-abap://guide/tool/GetInterfaceVersionDiff':
    '2c8b714e2825c64cd444957d4007b4f9d88211974be6c1b95c3636a6986edeea',
  'tiny library mcp-abap://guide/tool/GetFunctionModuleVersions':
    'f20e422244cca37e7e61c7508d1734dd270a6f618d2ac6febf4e162fbe97568f',
  'tiny library mcp-abap://guide/tool/GetFunctionModuleVersionSource':
    'd4ee4cf1e7d407e09e3bce2b83db3e8817ef99f3bcccfa9a5a6a37560b6765e8',
  'tiny library mcp-abap://guide/tool/GetFunctionModuleVersionDiff':
    '97defb2cd1fd44b822a2f051790279723c85f5d5e445130e7511c42b64705fc0',
  'tiny library mcp-abap://guide/tool/GetTableVersions':
    '54014316564afb45258badf6fcf683d3f3337d8747bd55bcb5ac1a89555a4226',
  'tiny library mcp-abap://guide/tool/GetTableVersionSource':
    '89b756174e312efecc34d2bfa09a85d8d1dfd0cc6e73148f0ed681ae02035f23',
  'tiny library mcp-abap://guide/tool/GetTableVersionDiff':
    '9d31b57165f51a37949767bbfa57c2c13a3cddfffa4e3533ef494894401e21ad',
  'tiny library mcp-abap://guide/tool/GetStructureVersions':
    'b77a4624000552714f26dbb50d4fd87ad63cb7aa5082c6e4a6696dcf7af2476b',
  'tiny library mcp-abap://guide/tool/GetStructureVersionSource':
    'd5db9b588e92124a83182e1e5b2fab9ed8f5a16445d915e48589236af05113c0',
  'tiny library mcp-abap://guide/tool/GetStructureVersionDiff':
    '2edf488141ba97d4eb2377810b5c9e9a8bc68f912a1d619f6341a262e5f8664a',
  'tiny library mcp-abap://guide/tool/GetDdlVersions':
    '77110a47e7c32036cc745adc0a3c90999edb3bfc08e933d65f6bb341ec025e8e',
  'tiny library mcp-abap://guide/tool/GetDdlVersionSource':
    '33e0bb70c0d624ae46c33214405f1f191cee52eeeda14e1215cc7a9699e774d4',
  'tiny library mcp-abap://guide/tool/GetDdlVersionDiff':
    '43b7cecf6fac40d9382d06c41de583e3e3e884660e754a7daeff99df9f15df23',
  'tiny library mcp-abap://guide/tool/GetBehaviorDefinitionVersions':
    '9f19c992ccdb35a2af440735f3d97cd07f621b74c05cd885991bf5667c1eadbb',
  'tiny library mcp-abap://guide/tool/GetBehaviorDefinitionVersionSource':
    '04c719dba2b663cd8d0ce8fdae515ad9d16b5d02297a5a15f0f5344533a803c7',
  'tiny library mcp-abap://guide/tool/GetBehaviorDefinitionVersionDiff':
    '8c90b8ab7297cc3896b6dfba054834d21909c72164ea5aeaf5e70e9c1e2299d4',
  'tiny library mcp-abap://guide/tool/GetMetadataExtensionVersions':
    'eaa6a61033e7cc8be8e64673e17a31f7808abf2bbecf576eeed2e27bea6f0b6b',
  'tiny library mcp-abap://guide/tool/GetMetadataExtensionVersionSource':
    'bc15f7c3345f0d9b382579348dad65beaf20fcdc7e3cd10e7c8eadf098c07c2f',
  'tiny library mcp-abap://guide/tool/GetMetadataExtensionVersionDiff':
    '78832a2e640e630cfc337e6892d3657843a10204f626a9f071aa606eb27f254d',
  'tiny library mcp-abap://guide/tool/GetTypeGroupVersions':
    '00758c1c9b6b49c57e238278dcd16c099c013ac2016782c48cb32b75d19245cc',
  'tiny library mcp-abap://guide/tool/GetTypeGroupVersionSource':
    '5c6e283c90326f8da29351cbd168dd75bb469fb2d28e10fa4474fd8223b19f38',
  'tiny library mcp-abap://guide/tool/GetTypeGroupVersionDiff':
    'bcf460213550de968088af42d3e255c1e498919cc113c05aae56cae1469f78de',
  'tiny library mcp-abap://guide/tool/GetTableTypeVersions':
    '1429a9e2e14493f25b142d94ce68d29f91df0d0ab19815749620b17c9a8e91e0',
  'tiny library mcp-abap://guide/tool/DebugStartListener':
    '75f3122b7b6055f2f9ba88d54bcae6d4126ffe6fc81de904fb6dcc2fddd2c7ed',
  'tiny library mcp-abap://guide/tool/DebugTakeOverListener':
    '450772003b069dbc42eb34414126f11cc7b5a15fcc8fba25312644aa4c0ac5de',
  'tiny library mcp-abap://guide/tool/DebugWait':
    '7b6aeef0eb289da5e3344232eab137a0d857b7490a39c4fdf93dd00fa273331b',
  'tiny library mcp-abap://guide/tool/DebugSetBreakpoints':
    'da227e0211bd225fa65126d07d8b06d37743ae5da2c2fc8677660cedf55b18f6',
  'tiny library mcp-abap://guide/tool/DebugDeleteBreakpoint':
    'c7f87853968452cc6fe24bdc8eb43da1c869e3016aefe174f871be50f531d72d',
  'tiny library mcp-abap://guide/tool/DebugListBreakpoints':
    'e7ac91cb098cf6dec434f91de9ac97b5135eae8e07df2d2b32cf3f1f38a4e11d',
  'tiny library mcp-abap://guide/tool/DebugGetStack':
    'a08956726c4c0b699921d22517987e48046efefca7065b2cf51c6d5c07938d73',
  'tiny library mcp-abap://guide/tool/DebugSetStackPosition':
    '7af4b1346fd55147d2a516cbb4159868f45e0182276cea531c248ffcc44388b2',
  'tiny library mcp-abap://guide/tool/DebugGetVariables':
    'fbfa6290d636c3f05e95d4ce7eb542b5a6cdbc1f52b73f7c69ecf41a966da1e6',
  'tiny library mcp-abap://guide/tool/DebugSetVariable':
    'a06b5e3f44dca23629eaa78043581d98b624125faa8e0bfeb092a1b41796d6de',
  'tiny library mcp-abap://guide/tool/DebugStep':
    '43b3630ec6a8b9890152e1c22caada3a04c16b5891e52dc67e2d62a98a1d2379',
  'tiny library mcp-abap://guide/tool/DebugStepToLine':
    '09078ffbc8a11f029e692f05d3da0bb1154679b356acd20140b57fa207df5b19',
  'tiny library mcp-abap://guide/tool/DebugTerminate':
    '3e96b81e45fbfa726401e8209dbe28f6540f00d67fb5f43595bad8500ee8b855',
  'tiny library mcp-abap://guide/tool/DebugSetSettings':
    'e55f4c63ad0610983b76c50b7ac608cdeb57abd4a9cd923d3e272d33989263d2',
  'tiny library mcp-abap://guide/tool/DebugCreateWatchpoint':
    '80f4e7c9f07a2801616437e0700c475dbcbca93746158e0b04972c03a56fc87d',
  'tiny library mcp-abap://guide/tool/DebugListWatchpoints':
    '419e0a7b96a6a7e1a31d0ffc4cd786e4236cc1758a818a5aaffc5daa6b6e0cdf',
  'tiny library mcp-abap://guide/tool/DebugDeleteWatchpoint':
    'ce477dc18714e9270c91417d3e69c240886c11d03fc0d2ab9e74df3e2966d5ab',
  'tiny library mcp-abap://guide/tool/DebugGetMemorySizes':
    '7a5ac63d955ef3ccfc0638e85c8e663b29a24838c0592ae2df38e8c04708579a',
  'tiny library mcp-abap://guide/tool/DebugCreateMemorySnapshot':
    '6bf3c3641c0b567ce8e52fb7c3d24a644b8082b741ddc8632b31e039843f2255',
  'tiny library mcp-abap://guide/tool/DebugStop':
    'ed15bb3425e9bcbbee8e788fedf7a667bb238cf73a5442a8e6adb0db67c6d9a6',
  'tiny library mcp-abap://guide/tool/AmdpDebugStart':
    '5d6ceb7072f4594ffc388974fce06e9498a3923b9a0dc7afd4d00a3697542bb7',
  'tiny library mcp-abap://guide/tool/AmdpDebugSetBreakpoints':
    'f542ebfde0b583181a7b7af50c9e3c886d2800aca0a3a9896b2d32c489678a48',
  'tiny library mcp-abap://guide/tool/AmdpDebugWait':
    '8ce99bc826216f1408be73003205e4d8066f8d090e7c657725a733a3d24b5a3f',
  'tiny library mcp-abap://guide/tool/AmdpDebugStep':
    '5f294d4733de3ed424351655404f3ef2aae78c3d7b246de237c9019b5c45df59',
  'tiny library mcp-abap://guide/tool/AmdpDebugGetTable':
    'e7ccb94d4071fe846c6c17e2e78bd01ac6b53d2ffc75da4a287f7529d877a4bd',
  'tiny library mcp-abap://guide/tool/AmdpDebugCancel':
    '62f93f728517d9491acb11cb4fde25007e3dbd622660f43ac451d9425e40fffc',
  'tiny library mcp-abap://guide/tool/AmdpDebugStop':
    'c916cfea9b9c6a82c1542c8cba7d5bbe537529cc15b1fca87388e702a2787aca',
  'tiny library mcp-abap://guide/tool/MemorySnapshotList':
    '0251cb79c268da127990a606c6812de8f2cef60f2ed7e91845d91469c05bd7e1',
  'tiny library mcp-abap://guide/tool/MemorySnapshotGet':
    '84257a6a38382e3fc5f624a049e242c802dbcbe7de74ca54171f8f216396fa6c',
  'tiny library mcp-abap://guide/tool/MemorySnapshotDelta':
    'dba27dcca8f983e0bb1d8fb756caa04453aeab315bbf819d2aab719979d64305',
  'tiny library mcp-abap://guide/tool/SearchObject':
    '71d4de518513933be41590a6da67311032acd6709fb3ee80246ccfde5133bf3e',
  'tiny library mcp-abap://guide/tool/SearchSource':
    '2516fce6fd47f26d130cf98ec86bb15500610c601cf854106f21e0b23cb2e0e2',
  'tiny library mcp-abap://guide/tool/GetObjectsList':
    'de7806c6d1eb311861685205cad4893a67603478c99672accbd552de92477514',
  'tiny library mcp-abap://guide/tool/GetObjectsByType':
    'de4f783e1bb85936eb214e907823a9e4cd5bced1cd9ada9e5819e9d2f49ea105',
  'tiny library mcp-abap://guide/tool/ListAbapGitRepos':
    'd06fae8029056ded9f95ae155b52d6b765c26772df5701d380275eff8db29c2e',
  'tiny library mcp-abap://guide/tool/CheckAbapGitExternalRepo':
    '81b0c076e0b6b6c6b23cbcf675c79c9541d044814a0e71b20eb013ee2a91f26d',
  'tiny library mcp-abap://guide/tool/GetAbapGitStaging':
    '17642d24fdac4570fcc77d3f89cfad255c0966c1c6bea95c60ce86493f320042',
  'tiny library mcp-abap://guide/tool/CheckAbapGitRepo':
    '3fa8556c0560e86ad1dc76e08a68c7c175a407918f41a683be7ab69dd7e31339',
  'tiny library mcp-abap://guide/tool/GetAbapGitFile':
    '19fafa7ac4d2db80ba8df39761b8db36b5c866361fb799068d69939d3a91ed6a',
  'tiny library mcp-abap://guide/tool/LinkAbapGitRepo':
    '759f38aee3bcef2df9028ac1d0f54bff868b3ae4d7a2925dac5cd4abb691646c',
  'tiny library mcp-abap://guide/tool/UnlinkAbapGitRepo':
    '2b546f2724dcc2b94ee93b34bfcba45699a5d7115dcf9c69ded0784a7a34caab',
  'tiny library mcp-abap://guide/tool/PullAbapGitRepo':
    'c43f831567a64fbf9108aaec7b0b205f9562c82890701c255019f9362a00f491',
  'tiny library mcp-abap://guide/tool/PushAbapGitRepo':
    'befba1fc38816937ad963dad3e8ae917e3346e1142af51bf291b17313eb97d7d',
  'tiny library mcp-abap://guide/tool/SwitchAbapGitBranch':
    '4b1bb5f23e6686c2ec64265f7760a56c1786cfa14887598d9a4164cc2a761eb4',
  'tiny alone mcp-abap://guide/index':
    '38454e5441d6fe9aeb8ff511f319f15f173b3f8c290f50e31d8af832194e4c20',
  'tiny alone mcp-abap://guide/scripts':
    'db463ddcd94745aa8a4601d64fb9b2ee717599a31c210a31ce0cd24ca86ff0c2',
  'tiny alone mcp-abap://guide/tool-search':
    '729f79b911ec9bdb556e37d0cbd90d3d44e47df478900a68e1a6e199f29ab15e',
  'tiny alone mcp-abap://guide/tools/class-interface':
    'dd4741741810e13c4ca619a757a206e6ab2e176ab69031b7832e0a01c0b2da27',
  'tiny alone mcp-abap://guide/tools/program-include':
    'bdcd6dda89147c36784bd997861c195c2e1ac2d6ef16c4b6a98148a902ef5afe',
  'tiny alone mcp-abap://guide/tools/function':
    'd311238e07d504cce59fc9a9c0bccfbe8bbfec7f39fb2b8384c404b6b49f5fda',
  'tiny alone mcp-abap://guide/tools/cds':
    '5882b51abae25f273bd06a43059e6b07142543f1e3853ae095b990ee532ef8bb',
  'tiny alone mcp-abap://guide/tools/ddic':
    'df2cdc1f835dd81b270e7ee25e943ba26a7811506fa796fcb7044cb2bc370419',
  'tiny alone mcp-abap://guide/tools/rap':
    'd0c9eafa3a31dcf10612400a4502563df8b37099b13d62660c955c852b9ead72',
  'tiny alone mcp-abap://guide/tools/package':
    '315c7ac5a5c63f316b1b8049504d2d64cb7c5f7fb07c17063da2b40001905ff5',
  'tiny alone mcp-abap://guide/tools/transport':
    'a2e5cefb56a7953b0533a1324b0d5ec64ed86eb4b1a98487d2bfbe5b68857095',
  'tiny alone mcp-abap://guide/tools/search':
    '8c6ad6d036dce76eb6b7f9791a8d639b2afa3046c46d41618020c9f714fd1b0d',
  'tiny alone mcp-abap://guide/tools/debugger':
    'e7ae2d7524087684a403440f7c223cd5dbf208e1cb2dc8471bfa29dd7006801d',
  'tiny alone mcp-abap://guide/tools/runtime-trace':
    'de1500bbeeb521fb11196504ce59cb9cce57d252ee8a46113d4fea64e914f1a6',
  'tiny alone mcp-abap://guide/tools/scripts-resources':
    '48e2e6ef15e69cb4ecded12f79d06fdfd18ed0133985d65dda0476f2d89a2404',
  'tiny alone mcp-abap://guide/usecase/analytics/explain-report':
    '7e8f76d07896549a320dfd4e0eeeaf02bd4c68ab2006a4254fc70b270549b738',
  'tiny alone mcp-abap://guide/usecase/analytics/change-impact':
    '68e1d1035cfe6382869799ef637aac92ef8c001a400ac8e9dbfd135609da902a',
  'tiny alone mcp-abap://guide/usecase/analytics/find-usages':
    '2c865ab5c040462aab823ea056c351bbab0eb06ab06f886224c9ca0be06b5263',
  'tiny alone mcp-abap://guide/usecase/analytics/document-development':
    '6483ff070328ed7840a1849f6b1e3a3b26a47de5a82a9ec02cd5bf26b5971c78',
  'tiny alone mcp-abap://guide/usecase/development/change-activate':
    '73ca6f107b2bccc96466b4154d3b3610908e1567d1d4253cea60f1a8991e25c5',
  'tiny alone mcp-abap://guide/usecase/development/create-rap':
    '0d4c47514627fb0a29629d2aa032bc918c5390852899927bca16cb5ed403391f',
  'tiny alone mcp-abap://guide/usecase/development/run-class-or-fm':
    'ebe3140cb7451a0fd91d12dfdad2e7b38c58b1b933573cf4eaa4752ac5ab1a20',
  'tiny alone mcp-abap://guide/usecase/support/debug':
    '5e25beacebea43f4e0bd8dee4553f599def5868ae5a31d931c67bffbc0f88c14',
  'tiny alone mcp-abap://guide/usecase/support/dump-analysis':
    'cd73e9b358be352d4e2e4f304ec080d5125574600edb4c73754615896c211ea4',
  'tiny alone mcp-abap://guide/usecase/support/trace-profile':
    'dc803e05f92a63da566a721c50070d9c0f22fea51b7a333accac1138a041a2ea',
  'tiny alone mcp-abap://guide/workaround/helper-class':
    '339f91a4d3e2858ca26ec38895ec5804912ec044c2c9b094157fea557c0ca4fe',
  'tiny alone mcp-abap://guide/workaround/run-sequence':
    'c0e47b5210143245315336501305d6162dd62a3c7834afb7545445a9670928d6',
  'tiny alone mcp-abap://guide/workaround/customizing':
    '24d093cb5625f41fb51883c6ef27b7c669650b7c729cd926dfe72943a0335634',
  'tiny alone mcp-abap://guide/workaround/logs':
    'b9928b2b1a86caa668a547705337e86d9679e70988fcac667f3b839cc09fa1cc',
  'tiny alone mcp-abap://guide/workaround/texts':
    '1a255565be596564cee86ea1335f9e94e996f60bcd4cab2f5b260839fdb8dbf3',
  'tiny alone mcp-abap://guide/workaround/field-catalog':
    'b027f941b2d64bcff690081f9dbea22339adb9cb601de165959258c0fd091a98',
  'tiny alone mcp-abap://guide/workaround/transport-keys':
    'a210512ead305aad37c5a359e4131c5c2f949dc6dd87c68c6b484812fa55419c',
  'tiny alone mcp-abap://guide/workaround/version-history':
    '2c135018c5d941ed0d9a69a43f66e8169a6ac1d24aea61856616733b9f75ac12',
  'tiny alone mcp-abap://guide/workaround/class-enhancement':
    '29463ee891e2c960876a3784721ec5362057121e8addc4a7b4d21ec7d282d8b1',
  'tiny alone mcp-abap://guide/tool/GetPackageContents':
    '818acaaaae67123e891f5c0a4906d28af833e4c3fa5e6b7c183510250280d62f',
  'tiny alone mcp-abap://guide/tool/GetInclude':
    '843c775fc49c520716e66d4a3a44a123d551873ccb101d97ddef55e5e78e7cb3',
  'tiny alone mcp-abap://guide/tool/GetIncludesList':
    'd5f405d55256564cccd4bc08f1b75a8a4116b15ac07441ade75f455cf14ae089',
  'tiny alone mcp-abap://guide/tool/GetMainPrograms':
    '8077563085586fc2c3cc6e36f2a0665b732dbb31b5a9b621e35e3c1d7ef646a0',
  'tiny alone mcp-abap://guide/tool/GetTypeGroup':
    'f8fbca9e191f17df5eeaed2f921e659fd89a0ecb478cae3d42f0d4798168564d',
  'tiny alone mcp-abap://guide/tool/GetEnhancements':
    'fd646e12a9ede1a54dd60609935bbcc9379ea61d81f88703632342c8c69b6ab3',
  'tiny alone mcp-abap://guide/tool/GetEnhancementSpot':
    '595d66704567dc1f42014b8846e44baf85f0036420d18d41195614d681f3c16b',
  'tiny alone mcp-abap://guide/tool/GetEnhancementImpl':
    '6c6ed65b4ea3f8e82185788d90317242e72632c89283de20e5d79c142c61d473',
  'tiny alone mcp-abap://guide/tool/GetTransport':
    'e5a541b10408a69b98bf4f21764c4b0f54b014e160440a398aa31ffaa0a2cb24',
  'tiny alone mcp-abap://guide/tool/ListTransports':
    'b9ee2cf6324e8ba68c82e614e373395e8c5010410a25e14ebf137c823b0c20ef',
  'tiny alone mcp-abap://guide/tool/ReadTransportObjects':
    '80dabdbdd2acaeca2a3d67c59f3e2083f2042a533b1be49c5dd76eac531d0cd8',
  'tiny alone mcp-abap://guide/tool/ReadTransportActionLog':
    'a6740d825f3cf1132cd6a4c63266902cc3d187ee532a7d10d0bf757366a121a8',
  'tiny alone mcp-abap://guide/tool/GetStructuresList':
    '6b2f5e90afc8e62195e91d42c24c63c291dea4a1af517b7e41a124b7b17907d3',
  'tiny alone mcp-abap://guide/tool/GetObjectVersions':
    '898920ed556ef39f60cba4c02516fb7bc339a931f1aa81a2011768ca0a17d640',
  'tiny alone mcp-abap://guide/tool/GetObjectDraft':
    '53e06491dbf34ea639ac4d2bc6388e196405956fa4c72367ce714d42713f416e',
  'tiny alone mcp-abap://guide/tool/GetObjectVersionSource':
    'b86b25005ae6fda0e89bed09190bcde6cbf8fbcb3a73f40494e2cb45b919f7ad',
  'tiny alone mcp-abap://guide/tool/GetObjectVersionDiff':
    'cbda13a9f5cf1cce9ed19c653671b21690cc76d1a967c9027eddbb5be2a0f3cb',
  'tiny alone mcp-abap://guide/tool/ListFunctionGroupIncludes':
    'dc0f31c3c3975d2507a016eca4e0833da8574aa19b312e84fb0aab5fc77ac504',
  'tiny alone mcp-abap://guide/tool/ListFunctionModules':
    '326fe104216deef260f3e4312d3bb978ad762a9c5d876feafbe0dad1995a5e2f',
  'tiny alone mcp-abap://guide/tool/GetTableSettings':
    '1f6f9eea317c2ddc1f418e1f166f707446b1e42fa2b30cbf5671b899f47fa87a',
  'tiny alone mcp-abap://guide/tool/GetDdicFields':
    'b8d758d02929f08d2d12c68bc134a158aa3d9aeb5c63a0ee033b9fb627ed2020',
  'tiny alone mcp-abap://guide/tool/GetTextElements':
    'a9dc83b450195f4e04949d7857e5e8b97ce05b1f4d161a2517a279b1731af6e0',
  'tiny alone mcp-abap://guide/tool/GetFunctionInclude':
    '55cb82c3446caa8ddf895cbfa547867ad9c415658a934e310ffaee9d288cafff',
  'tiny alone mcp-abap://guide/tool/GetServiceBindingPreviewUrl':
    '6ee04e106331c6bfe4ff69a76399db537d482e3ce8596f78f0c460e895ece81a',
  'tiny alone mcp-abap://guide/tool/GetTypeInfo':
    '6a767a5d44f29b1ed77ceade5d0ec788b250e0e872d3454ea20c697c3ad7ddc2',
  'tiny alone mcp-abap://guide/tool/GetTransaction':
    'ee54efad786e439d0863af00a30b1d37854524085990473875af290fc55d280a',
  'tiny alone mcp-abap://guide/tool/RuntimeListProfilerTraceFiles':
    'f06bc46731fdd74318bea63995ac31569db945686e65ceb42f3fa10de1b877a4',
  'tiny alone mcp-abap://guide/tool/RuntimeGetProfilerTraceData':
    '9b21bacad885bd16185a0d9586c04ac14e3e998dfa5d4fbdf5be0d3f5b4b3a81',
  'tiny alone mcp-abap://guide/tool/RuntimeGetDumpById':
    '501d16a896db79e5d8771959936789e18bce571ac4a00ad9ecc09f964bd45b3b',
  'tiny alone mcp-abap://guide/tool/RunATC':
    '81967feaa10a66036e3a284d3b51677a0dd769cb971a0b53f5c04d97a73427bf',
  'tiny alone mcp-abap://guide/tool/GetATCRunStatus':
    'b8025ae648fb8859ed6f8f466630c99f12d18694797703a6ca6a7ebcc0c6086b',
  'tiny alone mcp-abap://guide/tool/GetATCFindings':
    'dce3eb9066286ba952f7618ad9c3a086dc30beb2bf73b44e5c1abc22d0f26f0c',
  'tiny alone mcp-abap://guide/tool/ListATCResults':
    'c2c10c420f2cf5af9956c858efd33960e6d29c064fb6336ef097c4c31fff6405',
  'tiny alone mcp-abap://guide/tool/GetATCResult':
    '942675dcf4c632a552ac8501ccdf30dc45fa3f298b1759d0daf47e1c5836c657',
  'tiny alone mcp-abap://guide/tool/RuntimeAnalyzeProfilerTrace':
    '7ff05862b4066c83605c63723edde1c970fc196db42b92f53c7ab9a1d59b9f44',
  'tiny alone mcp-abap://guide/tool/RuntimeListFeeds':
    'c1114a511a039f262814ca6d992638bb377d34ee074367af650d475b7ed44270',
  'tiny alone mcp-abap://guide/tool/GetAbapKeywordDocumentation':
    'f8f06e809b0074c29cceeecf247bd452381fce4acde10c00bf6052249f77d87e',
  'tiny alone mcp-abap://guide/tool/RuntimeListSystemMessages':
    'a0a23920de409125be481d186326cdeedb3547ce44926b6363126a342439534f',
  'tiny alone mcp-abap://guide/tool/RuntimeGetGatewayErrorLog':
    'fefc92b5bda6535b7e4aa0b95d44960da75e96c8804a0273692e22d720489086',
  'tiny alone mcp-abap://guide/tool/GetWhereUsed':
    '8e6d0d35184d5db98fa1ee4c24921f1a8d8d843d9ed8037e182335ad7a892a89',
  'tiny alone mcp-abap://guide/tool/GetObjectInfo':
    'b80841ab3176a376fbf1438a8ca93894e171302dbfb765226f6d360ac7ceeb72',
  'tiny alone mcp-abap://guide/tool/GetInactiveObjects':
    'de0e1150995fa60bcc695dba56067f26944e0f89074179e13d137b974b03dfc1',
  'tiny alone mcp-abap://guide/tool/GetAdtTypes':
    '7aa8e48599af6de13d25510ff61996e7c750772728ff69b89c736723433cfea5',
  'tiny alone mcp-abap://guide/tool/GetObjectStructure':
    'd0d72582af65d8be9495ee594a62ea9ea03faafbc872189637e29b7fefcff23e',
  'tiny alone mcp-abap://guide/tool/GetObjectOutline':
    '0da415097e95c5e0b5dd5b6db85697109e84a6d35098d0d2cdc8967cea6b9b8a',
  'tiny alone mcp-abap://guide/tool/GetSourcePart':
    '33264477dbabe47af60812a8a5fdf4d34a5a387c63db600272830261c9a1f3f1',
  'tiny alone mcp-abap://guide/tool/GetObjectNodeFromCache':
    'd25cdc3ed7c9d55d948260b1f7f62a365b4d1603f3f03a0fb92cfa4e2f594a81',
  'tiny alone mcp-abap://guide/tool/DescribeByList':
    '4c165b9f0c1dc9d492353173bcd26cc8eea7c7c7c6a188825db7840d1b1f9905',
  'tiny alone mcp-abap://guide/tool/GetPackageTree':
    'f31f7a085321fa057b3cf311bd59ebda35ece20e911adf9e2d9af993743dd2e3',
  'tiny alone mcp-abap://guide/tool/GetTableContents':
    '0e1e2759118eb97459ee894cb64bfacabfa501c3d19739bd090963334e39f6aa',
  'tiny alone mcp-abap://guide/tool/GetSqlQuery':
    '2a7f90ed183c635a522b42314ccb9da811834c20bbf152f1f4c39f8eb534059f',
  'tiny alone mcp-abap://guide/tool/RuntimeCreateProfilerTraceParameters':
    '41b46a302cf012524b285a0b635df26572837ef62a40f329bbf523851f0e5aa3',
  'tiny alone mcp-abap://guide/tool/RuntimeRunClass':
    'abf3c44e90b129e2a084550e5091350541ce732a26c5c77729827aee9cad5d42',
  'tiny alone mcp-abap://guide/tool/RuntimeRunProgram':
    '531ccb0a89883b2a8979fec2807612e0fc75db001a837453dd4e5cbf0cbe83f9',
  'tiny alone mcp-abap://guide/tool/ActivateObjects':
    'ae95facd0c096f3c02f791670332a459b44d09ead99b01c4ba076d3a70d69150',
  'tiny alone mcp-abap://guide/tool/ActivateDomain':
    'c303174474189cff222bb55a467266c5922b2a05c66c507a8c37006021190f3f',
  'tiny alone mcp-abap://guide/tool/ActivateTableType':
    '8e56e5407728ae97cfee4830cb23c5ba3623059869cb64f7de1b0930333dbc64',
  'tiny alone mcp-abap://guide/tool/ActivateDataElement':
    'be68cedf40c013fb9f2f2da55722e2e2141a35fd574ac695187bcfeaf12e8d8e',
  'tiny alone mcp-abap://guide/tool/ActivateTable':
    'e6d1878f28fb9ac08369b2cf64537a5327de8b24a3385b7e53355a1a80923911',
  'tiny alone mcp-abap://guide/tool/ActivateStructure':
    '8e97011c668c873c5b40178a04e626d978b9143ad4fccfe002167d522ce6f57b',
  'tiny alone mcp-abap://guide/tool/ActivateDdl':
    '6efa3667c9ae470be53b62cb7f2863201b6b10fa888a9f5a409aeeaf2f57857c',
  'tiny alone mcp-abap://guide/tool/ActivateClass':
    '98a4621f105871613b705cf881b31a6f4119a0462f51a16ab749cfe1a6c90d9a',
  'tiny alone mcp-abap://guide/tool/ActivateInterface':
    '9647932cb83f5bfa4cfe9643e134b8808b7ed77da2d1c366baf973afe1aa31ae',
  'tiny alone mcp-abap://guide/tool/ActivateProgram':
    'b6b482ac48606ea11a6ba2ea471608788967ea42aaedbc4b3625418bcb0d2a0a',
  'tiny alone mcp-abap://guide/tool/ActivateInclude':
    '9aa6ba0d76808ace81021dea1956a703c080d9b818bca60268139aa40c68d826',
  'tiny alone mcp-abap://guide/tool/ActivateTypeGroup':
    '6e22a8787d8edb2a009a0ec8f51c65c03aa9a978da2237da133c7d74da994ea5',
  'tiny alone mcp-abap://guide/tool/ActivateFunctionModule':
    'b128941087653ae1e887f1d11da683cc64adc532680d635a231bdd0964585e4c',
  'tiny alone mcp-abap://guide/tool/ActivateFunctionGroup':
    'adeae571bc65b2571af1fee46f643d78b476d49d6c4ec79cb4481638ceaac5e8',
  'tiny alone mcp-abap://guide/tool/ActivateBehaviorDefinition':
    '56647ad82eaa83159e27fd475a14027b8a78f8268536ceafe40257a215f47c75',
  'tiny alone mcp-abap://guide/tool/ActivateMetadataExtension':
    '545f5de24ff61b049c8c47c577eae67e4fd74e64ac8be3ffc24a77a02d14cfb0',
  'tiny alone mcp-abap://guide/tool/ActivateServiceDefinition':
    '7051e1f757ce36a780cb0fd5476957ce04a85de91cdce25381cf169e7e193b4e',
  'tiny alone mcp-abap://guide/tool/ActivateServiceBinding':
    '3a5dc23d00c53ca5ffb93d259787cd419da7348880679a9be8970d9a138410bb',
  'tiny alone mcp-abap://guide/tool/CreatePackage':
    'ea2d2987fce33cff0234a74cc0df5ad38293d9e6b671767e8b16712aa7930742',
  'tiny alone mcp-abap://guide/tool/UpdatePackage':
    '4e3179b67aafd160b0fdd8eca2cb3ca8c12bd667fbd5cdb940771ef462029950',
  'tiny alone mcp-abap://guide/tool/DeletePackage':
    'c1b3251515e2788147b398b4603d5b5f2e70e8240bdd69778a1bc04e8bfe5501',
  'tiny alone mcp-abap://guide/tool/GetPackage':
    '2d70ffc884225f5e663951dc56073d1742fd15ef53a2d0d724174ca46e79397c',
  'tiny alone mcp-abap://guide/tool/CreateDomain':
    '1204df96e4fae6decb3166dccc2198a5c05fc9d0b98308cc4ae0b169c5bb4e84',
  'tiny alone mcp-abap://guide/tool/GetDomain':
    'b1a8f3cf957598cde10a7572ec5195bdfaef081d5cbfb51109ee56483fcac66d',
  'tiny alone mcp-abap://guide/tool/GetTableType':
    'f70280ae26d8952f91dc1a409d188b02bae7fad56b49a5848bb194707f6f7801',
  'tiny alone mcp-abap://guide/tool/CreateTableType':
    'c533434ac31a8670d6b93e7ec836e9a07adb9889ce6fc8d7d02c7a8361b402e5',
  'tiny alone mcp-abap://guide/tool/UpdateTableType':
    '4befb344cb1f6936728486ed0af0545a534d38bf6eccc3517ae8b5f9fedf2d30',
  'tiny alone mcp-abap://guide/tool/DeleteTableType':
    '40acc33779372d4c81eb45dbecab55241745bd4e38504c62c5e1181acad6551e',
  'tiny alone mcp-abap://guide/tool/CheckTableType':
    '203d72779d71062ad60ca8949de3a1a24dd79f8db1367630437a2fb43fcd37ca',
  'tiny alone mcp-abap://guide/tool/UpdateDomain':
    'c3b3518c7a2367a96a5629472eac29da7e612604138c18b068cc667eef96d5c8',
  'tiny alone mcp-abap://guide/tool/DeleteDomain':
    'f651e8a49e5eef5f65423ae8ea09db2fb00a8e881b1fce32932ccddd25554a00',
  'tiny alone mcp-abap://guide/tool/GetMessageClass':
    'c00044f288e909630fac4c6c398f8d18df15ac415275be68c849ee46e7eb2a0e',
  'tiny alone mcp-abap://guide/tool/CreateMessageClass':
    'b4f2dc90973bda1427ec56bec01744b1293f62dd674554ee01c87ad5e035f5b6',
  'tiny alone mcp-abap://guide/tool/UpdateMessageClass':
    '090126daaa7f0dc7e602ca13c22525ddc04c34cc89ed63b8a7d9525936591668',
  'tiny alone mcp-abap://guide/tool/DeleteMessageClass':
    '93f36e006343674521219e50b19ee96f34ec5dc8ece84cf5445ea2d8b859e66d',
  'tiny alone mcp-abap://guide/tool/GetMessageClassMessage':
    'b2115a9ff5a6a8894c5874e9bb6c2ecdae9076ecd64497ca7d78076ed5579210',
  'tiny alone mcp-abap://guide/tool/CreateMessageClassMessage':
    '3307c2e0ffbdf068f092907d4e2a8373e30327834a5f0d8ca17a58d514c7bc78',
  'tiny alone mcp-abap://guide/tool/UpdateMessageClassMessage':
    'f13988a6b9a3d2adf40d6440505112aa03710f51933864eefd4ad554eadca8d2',
  'tiny alone mcp-abap://guide/tool/DeleteMessageClassMessage':
    'f419496bef28efa5254dd0056ab00c3dc8260a371cf38b80c24f37068f8c2ad1',
  'tiny alone mcp-abap://guide/tool/CreateDataElement':
    'cbb2fafe5be600b0f7188b10174e66b08fdb80ba6f1d6009208165decd06f154',
  'tiny alone mcp-abap://guide/tool/GetDataElement':
    '71b786c44d609f2dad79f3ff5da2a0fb20dca13c245a1ae19a260c912a9b39e1',
  'tiny alone mcp-abap://guide/tool/UpdateDataElement':
    '8a55c61489c69d0209b3efcf5924486bed9d3ba9e7be46449e19e11c00b538e7',
  'tiny alone mcp-abap://guide/tool/DeleteDataElement':
    '93967a6f284a37b502063498e842c3b84a3edbb5835882ed43a9ab99ee56dcc1',
  'tiny alone mcp-abap://guide/tool/CreateTransport':
    'c73618f83f60040847c3ff9f117f826ee90aa519b18b018dd68202a0fe6cbea4',
  'tiny alone mcp-abap://guide/tool/CreateTransportTask':
    '27cbff8ab92f0da8fed1b13831ad7cb2a82c3c51332ccdf2b9838213ec58f430',
  'tiny alone mcp-abap://guide/tool/RemoveTransportObject':
    '7f4fdc95cb930e2f3f1764d82d716fa28bed880002ae25ae7670143435acf188',
  'tiny alone mcp-abap://guide/tool/SortAndCompressTransportTask':
    'd0317e9b2f3d1ce54f75ec73deaba7c22c9a4418b22b886997d335f4f43182c0',
  'tiny alone mcp-abap://guide/tool/MoveTransportObjects':
    'ca29755cfaa11086a201f94272645b1dd3027e3c5ac7cae907d52d733cc5c4dd',
  'tiny alone mcp-abap://guide/tool/AddTransportObject':
    '4b85cee3b84ab34ded6bce9ae1f3c66087e232bf77e6d549c944d773850063ca',
  'tiny alone mcp-abap://guide/tool/CreateTable':
    '1aed12fcaa519d22d9e6c900f011eaa0c1ef3c58bd50e4526803a39e8987b391',
  'tiny alone mcp-abap://guide/tool/GetTable':
    'fb20868fd3b3ad2ff3c3790085b9c196a42d3efc39be0e5f6cceeca877f54def',
  'tiny alone mcp-abap://guide/tool/UpdateTable':
    'c48d2387e0d0700f6cf6a2c25a686928c490e1f0a5f4a8d75ca32a879a9645d4',
  'tiny alone mcp-abap://guide/tool/UpdateTableSettings':
    '596ecbf411c2889eae8d3e83dbc56d531986c768dddadd46e15f74c3d58f6d54',
  'tiny alone mcp-abap://guide/tool/UpdateTextElements':
    '0fede6d6752ab1455acb2c6c9f1ed732c70dd0ed4fd8c56e337df41c164dfc44',
  'tiny alone mcp-abap://guide/tool/DeleteTable':
    '8f263543dd20965ee7e3438b321bfa02051021eee844176ea3158f0de8f745cd',
  'tiny alone mcp-abap://guide/tool/CreateStructure':
    '3b25848a3f48220365a3bdf7f287abc0e99bded1584921b810651eab4c449a22',
  'tiny alone mcp-abap://guide/tool/GetStructure':
    '0befdb0c57cd7ff45a35d248a6fb584f35a20ab539cc4c93615fbcfcc2b1a40c',
  'tiny alone mcp-abap://guide/tool/UpdateStructure':
    '1a319cbf769e9056c922314c717f8bdda5662928c3b6e2fd7022d6e30110daf7',
  'tiny alone mcp-abap://guide/tool/DeleteStructure':
    'e3180b56d0f9009069d8e86bf61e94050e5b022fd6c4178d6d255f82b4a825f4',
  'tiny alone mcp-abap://guide/tool/CreateDdl':
    '03ebf454f91835233e11d7849d4ae4ba8c29934ef8b496162ebf9cafa1229d1d',
  'tiny alone mcp-abap://guide/tool/GetDdl':
    '265850b037d4a7d6d9885d076ea5ce06944f36c4692471c9acbc889fd0d1407d',
  'tiny alone mcp-abap://guide/tool/UpdateDdl':
    '91a056d477feba6879c151cded9309816a81ae5d1e6a1aa74e68a8248c3636d1',
  'tiny alone mcp-abap://guide/tool/DeleteDdl':
    '2814b22c4e9cfcfb0896e1ac06199115a3e9d6b902253845e4869db0680a94ad',
  'tiny alone mcp-abap://guide/tool/CreateServiceDefinition':
    '2e6842d5eaf6b9a7479023fd554dd60654a663296b5bb9cbd61841f9e378b10b',
  'tiny alone mcp-abap://guide/tool/GetServiceDefinition':
    '9cb3bcab2cc42e20409aae00370504d7fda541a2e9083a76d5492096375aa859',
  'tiny alone mcp-abap://guide/tool/UpdateServiceDefinition':
    '95da27ede4a5bf980efc40f2842329ebb0f2f63b4ea3a5667019132d5e53fa1a',
  'tiny alone mcp-abap://guide/tool/DeleteServiceDefinition':
    '6c352eb7fe0c4bf1bed5da7363eaafdacf96de40628a9ffc4014ec035a34e25b',
  'tiny alone mcp-abap://guide/tool/CreateServiceBinding':
    '3da74e8e80a64f9488cd8b84781cb736ec156b0eca9ba5590bb821ca22c77dcf',
  'tiny alone mcp-abap://guide/tool/ListServiceBindingTypes':
    '7970bacfbd2ea3da076c1c536d013425447681ee0dd55a89818e5996c039c1b1',
  'tiny alone mcp-abap://guide/tool/GetServiceBinding':
    '006975d18a499434c7e5a1aff57e88fd08531d263a49050f15b8f4562fb249a0',
  'tiny alone mcp-abap://guide/tool/UpdateServiceBinding':
    '81fcba308d3ff9b714893edfaab45f50513e5167f85419d8a414c28176b3e2ae',
  'tiny alone mcp-abap://guide/tool/ValidateServiceBinding':
    'b36a1775baac3eaab4950fb73216b1eb39f0c20819c36eaef04a154a9ef356be',
  'tiny alone mcp-abap://guide/tool/DeleteServiceBinding':
    '1983ba7766f10608115327e2ffee5a9057495b0aa74b078e7ff99f7b8c7cc0ea',
  'tiny alone mcp-abap://guide/tool/GetClass':
    '9a6235d2a1233361212100100c5076f425a1c47813f2e93a53c26f3b66f36014',
  'tiny alone mcp-abap://guide/tool/CreateClass':
    '9389a8352acc50c6b5190beee4c6d6166b0e8d6e461df216e2ace8fadc82b6a0',
  'tiny alone mcp-abap://guide/tool/UpdateClass':
    '113faba9dab5181d2dca44f8497f2e2fe88cd15c1c67371b2f19fb6f4b5e464d',
  'tiny alone mcp-abap://guide/tool/DeleteClass':
    '182389067823735840f73302d4d9a38ddf8e2c05fe33aeb7019c306ca57bac31',
  'tiny alone mcp-abap://guide/tool/CreateUnitTest':
    '7faba3cc23b4dc5fe393c7ae819861216f59d7ceee945e9693b283e29f24a166',
  'tiny alone mcp-abap://guide/tool/RunUnitTest':
    '13747b8150935c028957b023ad2694819476a0192333ec8c2a065660a0234f48',
  'tiny alone mcp-abap://guide/tool/GetUnitTestResult':
    '29b5139da8e17e972411d50dfd0cb056cd181e5df595098958588c74fdb76023',
  'tiny alone mcp-abap://guide/tool/UpdateUnitTest':
    '97411aa0052abcc46f0bb61566efed9470cb82d338037de0afbb4cd286755414',
  'tiny alone mcp-abap://guide/tool/DeleteUnitTest':
    'f888d8c40532b7a6935c73b34a3e766e6861e31a601c60298cca4aa265b9a4d8',
  'tiny alone mcp-abap://guide/tool/CreateCdsUnitTest':
    'd3fc66b4b3fc7334fc7d2fff6de68eeea4439210f0ac8521c3f4a6945f51b150',
  'tiny alone mcp-abap://guide/tool/UpdateCdsUnitTest':
    '2b0e73fd8d6b59ece508cee499484f5ee54476de097d909af8f317509c1208a6',
  'tiny alone mcp-abap://guide/tool/DeleteCdsUnitTest':
    '17a71ecdfcd55d2ab87adb974b70388cba02fa66d036b7e41ec14bb32c25caba',
  'tiny alone mcp-abap://guide/tool/RunCdsUnitTest':
    'cc0f9915b7ee2c870ff2d4facbdfaf66ddae335187c8deac7813215a77398f4e',
  'tiny alone mcp-abap://guide/tool/CreateProgramUnitTest':
    '09eb7c26b74fa4aacb651bc31c2c85ceccc7d5a481e2dfeb80bdda109041d0da',
  'tiny alone mcp-abap://guide/tool/UpdateProgramUnitTest':
    '231eaa848fa4354d283069dc518de0c435dba433d460629c3f18aa83a30a4d49',
  'tiny alone mcp-abap://guide/tool/RunProgramUnitTest':
    '8f2ff09447f14692f1ccebae2e3ca9aa4357ea8fea5a4f8e915db8548dd4ebae',
  'tiny alone mcp-abap://guide/tool/CreateFunctionGroupUnitTest':
    'd20ba5a313efec082153b8c592100707571ebc8585da2ea8f8e4cd4f2c03b7db',
  'tiny alone mcp-abap://guide/tool/UpdateFunctionGroupUnitTest':
    '04ba49d4919cb95c2619d62adbe8d1321e223c4b4384c524a81b7175b898a03f',
  'tiny alone mcp-abap://guide/tool/RunFunctionGroupUnitTest':
    'c206ade1cda217059af113f6c3f1c8a67e8833a1cadd44b1235b07c6c776b7c4',
  'tiny alone mcp-abap://guide/tool/RunFunctionModuleUnitTest':
    'e0df612ec5ec5d061763ca9391493e64d2e0393e92a762e25afe7ebddacabfc9',
  'tiny alone mcp-abap://guide/tool/RunAbapUnit':
    'c5770788c9a8d11a5b79211dc5bedc0085e1fac7636187e11d6616907f2d1962',
  'tiny alone mcp-abap://guide/tool/GetLocalTestClass':
    '293ce03ec60e0ad48412a62ad066f8dcd3627f439f11ba8bf460e1b35f271aa5',
  'tiny alone mcp-abap://guide/tool/UpdateLocalTestClass':
    '653ccfd913d2ff351784fc0ae154e5811c2f57f94ed199dd3f847f1fd8be5c7f',
  'tiny alone mcp-abap://guide/tool/DeleteLocalTestClass':
    'df18f9935d4794008ec267e938695a3db6ec6f9cd0b8fe480dad5ba767b74d54',
  'tiny alone mcp-abap://guide/tool/GetLocalTypes':
    '0a4638c0939c2ea9edb17c000b1955249b146914e77fed0a22edc55e0c597ade',
  'tiny alone mcp-abap://guide/tool/UpdateLocalTypes':
    '73644dc0ac9f3293b0bd83cbe08bfcc916d13f57ab610470bf549886542de406',
  'tiny alone mcp-abap://guide/tool/DeleteLocalTypes':
    '262c1ba7a7b5fcaf702db3d2accb841be6e1239521e0bb1754f6e654b595de12',
  'tiny alone mcp-abap://guide/tool/GetLocalDefinitions':
    '5e93423ab0e3ee9690f08e8950a0a51838af0069a36b27236ee011d4b8a4513b',
  'tiny alone mcp-abap://guide/tool/UpdateLocalDefinitions':
    'c7b90bfaf8b2b96ac64b72691977f4ddd37f7f24dab39538bc096a905571b0ac',
  'tiny alone mcp-abap://guide/tool/DeleteLocalDefinitions':
    '06b6003094dc3d5b09fcacff3762936966d8e0df32e8a39f694c9f52bc47a1bc',
  'tiny alone mcp-abap://guide/tool/GetLocalMacros':
    '3e819809a6a75f0e54e37801db969fc9641bf10cbf0ce350433f94f947f1ebfa',
  'tiny alone mcp-abap://guide/tool/UpdateLocalMacros':
    '071646e681fea59f365f7de32f6b85f5120aa0f9a2f6af7041f5d6dee68a2cbc',
  'tiny alone mcp-abap://guide/tool/DeleteLocalMacros':
    '9fb0f881071632ce3cf13fc62a8262752ffe1b71f748828588196b6fc8159e3e',
  'tiny alone mcp-abap://guide/tool/CreateInclude':
    'b41a730e863f1290a93cd331ce7d9485692fae8a958c34aaf605fa5480e2492f',
  'tiny alone mcp-abap://guide/tool/UpdateInclude':
    '4b4c5c7ebd89dcbc755345e4a7f16809e5655cde16e9b756477bedc588af7776',
  'tiny alone mcp-abap://guide/tool/UpdateIncludeMetadata':
    '92d22c9ac89a07c92c633056dd2f6d2f6759cd412caa382848a52038aab39609',
  'tiny alone mcp-abap://guide/tool/UpdateSourcePart':
    '0d5b8fc0bf0dbb475062b135a74f23b19582b858e5b5a07dfdf22771d538efe9',
  'tiny alone mcp-abap://guide/tool/DeleteInclude':
    '2b4b93f2633c7ae562ac7c3ca742bfc012509009e1c1983f1f029314469c4db3',
  'tiny alone mcp-abap://guide/tool/CreateTypeGroup':
    'd634f2601180ad818e928ded718e7b5b6462de0a9ffc3c9e4df1a0cb88d29518',
  'tiny alone mcp-abap://guide/tool/UpdateTypeGroup':
    'a75c96c14928a0b61ed1642a7ee555723fecfa3db4975a86c1e95ecc40a6c44b',
  'tiny alone mcp-abap://guide/tool/DeleteTypeGroup':
    'f0b3bbe690818f797d8cb2383437ed80cdb0c83a89c7ee8a7cc5bf1b068ff2dd',
  'tiny alone mcp-abap://guide/tool/CreateProgram':
    'f88be422d51d0222ea1cb09593bcf9b0285913691be1404d1aa3c219325b0990',
  'tiny alone mcp-abap://guide/tool/GetProgram':
    'b8832061b53cfa6b5c16ca9151c9383486e11752b9f1694c8551509ed611b444',
  'tiny alone mcp-abap://guide/tool/UpdateProgram':
    'b234f9fe17dd33f10caea8b5b5144faf837f1fc2e41dc8fa692852d99f6dfda0',
  'tiny alone mcp-abap://guide/tool/DeleteProgram':
    'ab1d3e68e9cdacf3d8e2aba96da04fa6f25b5e036acea987b5436397d7c8ac49',
  'tiny alone mcp-abap://guide/tool/CreateInterface':
    '696a5553ccb4e41c773a42887a4f827df460557c17614181255755a7f35e208b',
  'tiny alone mcp-abap://guide/tool/GetInterface':
    '8a0d1e1553186db41b75f97160442993e5cc523965ecf1a882439c15c9e0c3e0',
  'tiny alone mcp-abap://guide/tool/UpdateInterface':
    '0f9dd2424ae699a1bdabf096a430fd24d86709b417d09e5d611fbab1d238a6c6',
  'tiny alone mcp-abap://guide/tool/DeleteInterface':
    'a5fb089b39e6e97a8cbd0b80d32088a208d01951980930e75734c7fb133bb354',
  'tiny alone mcp-abap://guide/tool/CreateFunctionGroup':
    '937ec74f55f6be36c4186e3814bc4e2051b4d3af031163b54f2278e73b662f0d',
  'tiny alone mcp-abap://guide/tool/GetFunctionGroup':
    'd8978b3b9129bddd1a5a45a62ae0db7a6007fbdca03fc6b136b29558a64ee784',
  'tiny alone mcp-abap://guide/tool/UpdateFunctionGroup':
    '78bbe11744a869630843361521ff06005c758fc7d23bd1092984d0cf5dfbbb32',
  'tiny alone mcp-abap://guide/tool/DeleteFunctionGroup':
    '036baec055ca309fe36006a82bb1a1ede36c8e1dc630feed8f9f8c64ec661535',
  'tiny alone mcp-abap://guide/tool/CreateFunctionModule':
    'a57821e18644379db45714e0ac0b68e3e0ef4f43ffe4f907a41729b976b51608',
  'tiny alone mcp-abap://guide/tool/GetFunctionModule':
    'dca7913afb5869e1ac8f8a586cb9da92164b3e3ab963c4a9c9ba90a4fcc06177',
  'tiny alone mcp-abap://guide/tool/UpdateFunctionModule':
    '9809344be887c8fcf289ebbb7eac55a22758f6dce479b3e0870738e7f29c2885',
  'tiny alone mcp-abap://guide/tool/DeleteFunctionModule':
    '83501a868aa236e5197f7faa0d0d1a515cd281e3d9d5a7a49ae8fb33cf7fb93a',
  'tiny alone mcp-abap://guide/tool/CreateFunctionInclude':
    '50a4f15ac2af66b07e7d42c0dc74fc087018419f450759ef797915246b09004a',
  'tiny alone mcp-abap://guide/tool/UpdateFunctionInclude':
    'adabdda9abc29bd219de2f0b444ce066a15496a15437db594accfacfd137a3fa',
  'tiny alone mcp-abap://guide/tool/DeleteFunctionInclude':
    '99026d491c1fe04d1d30e4c511ed8234e5290b18a62869a9af060d9b00186ac6',
  'tiny alone mcp-abap://guide/tool/CreateBehaviorDefinition':
    '98a98d77746658ffe770451c0bae57fb015147de484f44944412255e21b7aebe',
  'tiny alone mcp-abap://guide/tool/GetBehaviorDefinition':
    'cbf189c70065a28c5ba72e14b60e3e39105b2e1d7e012d20d1dcb78e6f1e74c0',
  'tiny alone mcp-abap://guide/tool/UpdateBehaviorDefinition':
    '9f94f198f0340bb9fb75b94e3d4dbf90c904143fe4a35785346d8320835049e5',
  'tiny alone mcp-abap://guide/tool/DeleteBehaviorDefinition':
    '26f89dc6f7693e1c3fca1f3f179ae2fe5b4ad326f49129d13d77d4896be5e615',
  'tiny alone mcp-abap://guide/tool/CreateBehaviorImplementation':
    '3310a3698c454259a556e60ea84f1eb51bcce8c9063f9b50a0d94dd8fd62fa77',
  'tiny alone mcp-abap://guide/tool/GetBehaviorImplementation':
    '85a9205eccda07e8bd4518ced588d020d8a03d76d4f6d980d391128002570304',
  'tiny alone mcp-abap://guide/tool/UpdateBehaviorImplementation':
    '50de20caf377d36d9d7e6fc657c1ab9e6d9918bc6b3f080d0bde7d96d818b049',
  'tiny alone mcp-abap://guide/tool/DeleteBehaviorImplementation':
    '191a2ca15e498c4a85d22c239d8e8f8ce1b2627d6e49d173a5ab4691b3b23c29',
  'tiny alone mcp-abap://guide/tool/CreateMetadataExtension':
    'c72db08410f06f57c847cac6ed8fc24a6b38c811997587fc392df0d00dabb7cd',
  'tiny alone mcp-abap://guide/tool/GetMetadataExtension':
    '96017fc9e0fd6abcd226bd4e7d8f7a4a57ade85d3345e6551e4b1f1e075a584b',
  'tiny alone mcp-abap://guide/tool/UpdateMetadataExtension':
    'a0c1c5b8a12fe986c98bfb375c64ec0890157f550139d64c08a08d24acee746c',
  'tiny alone mcp-abap://guide/tool/DeleteMetadataExtension':
    'd367480adbf8844cca58b1bd1695283854f456271c2b74965dfd4469baba9d29',
  'tiny alone mcp-abap://guide/tool/CheckBehaviorDefinition':
    'd69cfefaf5db8abeacf81066a95afc67761767b8c9102cf8dccc607e1eb4d80f',
  'tiny alone mcp-abap://guide/tool/CheckClass':
    '78e62622ea1a12783d2bd02c78168578b2b0ad92871eecec6cd615fe6770080c',
  'tiny alone mcp-abap://guide/tool/CheckDataElement':
    'cdada196ec869e4487dc01f0a26bcf1c8927383990dcb00b275069501c146751',
  'tiny alone mcp-abap://guide/tool/CheckDomain':
    'df3e431f23747dc8782bad0484bcd5c698a0ef56eeda754f64b301b22ee96ef7',
  'tiny alone mcp-abap://guide/tool/CheckFunctionGroup':
    '848fb3ef13f275daad5b17d0ef54efc7bc1fda0a28518deecc0c257438967d26',
  'tiny alone mcp-abap://guide/tool/CheckFunctionModule':
    '95dcad39f958d42f04145dfc3eec655eafaa79b891eb8bff51c460f6f5bf6d30',
  'tiny alone mcp-abap://guide/tool/CheckInterface':
    'ff38956ca85dfc587c161e00b0e86c398fbe854290b816b1a4329d9100eadbd5',
  'tiny alone mcp-abap://guide/tool/CheckMetadataExtension':
    'd079def726598dfb73a5629188e539800ab3dec01fe681a40dbfa509487dc5ef',
  'tiny alone mcp-abap://guide/tool/CheckPackage':
    'fdd5740ba15bdea97beaef761aeb1203149c295bce16500b03e11f5c675ee580',
  'tiny alone mcp-abap://guide/tool/CheckProgram':
    'df9e42d8a61bc9dab858cd59b8db935abbfd36c8fcc226f58069b7ddb22ce037',
  'tiny alone mcp-abap://guide/tool/CheckStructure':
    '8b3b0ac695991ecff9061e4133a61fb220a3c2641a7bc1ee473fcbf72392edbf',
  'tiny alone mcp-abap://guide/tool/CheckTable':
    'a453f243d45ef07ff0e6c4ede82b13b8657745d7c5a775cc6db224ef88064237',
  'tiny alone mcp-abap://guide/tool/CheckDdl':
    '742317d77c4661e160b7c7dce21a2866db0b37a64a6fa38c4a321b05ff0300f4',
  'tiny alone mcp-abap://guide/tool/GetClassVersions':
    'de34d0db2e8747fa272cbc4666633d8f05524e1573d6f08baf34ffc7b307c801',
  'tiny alone mcp-abap://guide/tool/GetClassVersionSource':
    '2f82ba91f8e9df7467171fca91b1d36a686e018603dfa6d4c26836d5a4bad911',
  'tiny alone mcp-abap://guide/tool/GetClassVersionDiff':
    'c6b13755bde527a0cc95555c15f8331a28e4e71a5a7a6c46b860990989a6c9da',
  'tiny alone mcp-abap://guide/tool/GetProgramVersions':
    '0570750f76a76287ca66b4b65cda2bc9398e90e0511552a1f0e2017731210247',
  'tiny alone mcp-abap://guide/tool/GetProgramVersionSource':
    'cbb73759cab4b625cc58ea22b08191dfd03489c94f9aae785d0a6fecc23839e5',
  'tiny alone mcp-abap://guide/tool/GetProgramVersionDiff':
    '3827ce68b8bf69c0899bceea93de52c0f71f4e40b618411647f90b516f5b6753',
  'tiny alone mcp-abap://guide/tool/GetInterfaceVersions':
    '736b2c3f5e085fcdf674d8d26b26870f40acc5b40375706d015a3fb26c86c90e',
  'tiny alone mcp-abap://guide/tool/GetInterfaceVersionSource':
    '0b3020ee19ff3a1e91f13a9ff0522c3f9387c71c46d759b8649a3dd6e68a6469',
  'tiny alone mcp-abap://guide/tool/GetInterfaceVersionDiff':
    '2c8b714e2825c64cd444957d4007b4f9d88211974be6c1b95c3636a6986edeea',
  'tiny alone mcp-abap://guide/tool/GetFunctionModuleVersions':
    'f20e422244cca37e7e61c7508d1734dd270a6f618d2ac6febf4e162fbe97568f',
  'tiny alone mcp-abap://guide/tool/GetFunctionModuleVersionSource':
    'd4ee4cf1e7d407e09e3bce2b83db3e8817ef99f3bcccfa9a5a6a37560b6765e8',
  'tiny alone mcp-abap://guide/tool/GetFunctionModuleVersionDiff':
    '97defb2cd1fd44b822a2f051790279723c85f5d5e445130e7511c42b64705fc0',
  'tiny alone mcp-abap://guide/tool/GetTableVersions':
    '54014316564afb45258badf6fcf683d3f3337d8747bd55bcb5ac1a89555a4226',
  'tiny alone mcp-abap://guide/tool/GetTableVersionSource':
    '89b756174e312efecc34d2bfa09a85d8d1dfd0cc6e73148f0ed681ae02035f23',
  'tiny alone mcp-abap://guide/tool/GetTableVersionDiff':
    '9d31b57165f51a37949767bbfa57c2c13a3cddfffa4e3533ef494894401e21ad',
  'tiny alone mcp-abap://guide/tool/GetStructureVersions':
    'b77a4624000552714f26dbb50d4fd87ad63cb7aa5082c6e4a6696dcf7af2476b',
  'tiny alone mcp-abap://guide/tool/GetStructureVersionSource':
    'd5db9b588e92124a83182e1e5b2fab9ed8f5a16445d915e48589236af05113c0',
  'tiny alone mcp-abap://guide/tool/GetStructureVersionDiff':
    '2edf488141ba97d4eb2377810b5c9e9a8bc68f912a1d619f6341a262e5f8664a',
  'tiny alone mcp-abap://guide/tool/GetDdlVersions':
    '77110a47e7c32036cc745adc0a3c90999edb3bfc08e933d65f6bb341ec025e8e',
  'tiny alone mcp-abap://guide/tool/GetDdlVersionSource':
    '33e0bb70c0d624ae46c33214405f1f191cee52eeeda14e1215cc7a9699e774d4',
  'tiny alone mcp-abap://guide/tool/GetDdlVersionDiff':
    '43b7cecf6fac40d9382d06c41de583e3e3e884660e754a7daeff99df9f15df23',
  'tiny alone mcp-abap://guide/tool/GetBehaviorDefinitionVersions':
    '9f19c992ccdb35a2af440735f3d97cd07f621b74c05cd885991bf5667c1eadbb',
  'tiny alone mcp-abap://guide/tool/GetBehaviorDefinitionVersionSource':
    '04c719dba2b663cd8d0ce8fdae515ad9d16b5d02297a5a15f0f5344533a803c7',
  'tiny alone mcp-abap://guide/tool/GetBehaviorDefinitionVersionDiff':
    '8c90b8ab7297cc3896b6dfba054834d21909c72164ea5aeaf5e70e9c1e2299d4',
  'tiny alone mcp-abap://guide/tool/GetMetadataExtensionVersions':
    'eaa6a61033e7cc8be8e64673e17a31f7808abf2bbecf576eeed2e27bea6f0b6b',
  'tiny alone mcp-abap://guide/tool/GetMetadataExtensionVersionSource':
    'bc15f7c3345f0d9b382579348dad65beaf20fcdc7e3cd10e7c8eadf098c07c2f',
  'tiny alone mcp-abap://guide/tool/GetMetadataExtensionVersionDiff':
    '78832a2e640e630cfc337e6892d3657843a10204f626a9f071aa606eb27f254d',
  'tiny alone mcp-abap://guide/tool/GetTypeGroupVersions':
    '00758c1c9b6b49c57e238278dcd16c099c013ac2016782c48cb32b75d19245cc',
  'tiny alone mcp-abap://guide/tool/GetTypeGroupVersionSource':
    '5c6e283c90326f8da29351cbd168dd75bb469fb2d28e10fa4474fd8223b19f38',
  'tiny alone mcp-abap://guide/tool/GetTypeGroupVersionDiff':
    'bcf460213550de968088af42d3e255c1e498919cc113c05aae56cae1469f78de',
  'tiny alone mcp-abap://guide/tool/GetTableTypeVersions':
    '1429a9e2e14493f25b142d94ce68d29f91df0d0ab19815749620b17c9a8e91e0',
  'tiny alone mcp-abap://guide/tool/DebugStartListener':
    '75f3122b7b6055f2f9ba88d54bcae6d4126ffe6fc81de904fb6dcc2fddd2c7ed',
  'tiny alone mcp-abap://guide/tool/DebugTakeOverListener':
    '450772003b069dbc42eb34414126f11cc7b5a15fcc8fba25312644aa4c0ac5de',
  'tiny alone mcp-abap://guide/tool/DebugWait':
    '7b6aeef0eb289da5e3344232eab137a0d857b7490a39c4fdf93dd00fa273331b',
  'tiny alone mcp-abap://guide/tool/DebugSetBreakpoints':
    'da227e0211bd225fa65126d07d8b06d37743ae5da2c2fc8677660cedf55b18f6',
  'tiny alone mcp-abap://guide/tool/DebugDeleteBreakpoint':
    'c7f87853968452cc6fe24bdc8eb43da1c869e3016aefe174f871be50f531d72d',
  'tiny alone mcp-abap://guide/tool/DebugListBreakpoints':
    'e7ac91cb098cf6dec434f91de9ac97b5135eae8e07df2d2b32cf3f1f38a4e11d',
  'tiny alone mcp-abap://guide/tool/DebugGetStack':
    'a08956726c4c0b699921d22517987e48046efefca7065b2cf51c6d5c07938d73',
  'tiny alone mcp-abap://guide/tool/DebugSetStackPosition':
    '7af4b1346fd55147d2a516cbb4159868f45e0182276cea531c248ffcc44388b2',
  'tiny alone mcp-abap://guide/tool/DebugGetVariables':
    'fbfa6290d636c3f05e95d4ce7eb542b5a6cdbc1f52b73f7c69ecf41a966da1e6',
  'tiny alone mcp-abap://guide/tool/DebugSetVariable':
    'a06b5e3f44dca23629eaa78043581d98b624125faa8e0bfeb092a1b41796d6de',
  'tiny alone mcp-abap://guide/tool/DebugStep':
    '43b3630ec6a8b9890152e1c22caada3a04c16b5891e52dc67e2d62a98a1d2379',
  'tiny alone mcp-abap://guide/tool/DebugStepToLine':
    '09078ffbc8a11f029e692f05d3da0bb1154679b356acd20140b57fa207df5b19',
  'tiny alone mcp-abap://guide/tool/DebugTerminate':
    '3e96b81e45fbfa726401e8209dbe28f6540f00d67fb5f43595bad8500ee8b855',
  'tiny alone mcp-abap://guide/tool/DebugSetSettings':
    'e55f4c63ad0610983b76c50b7ac608cdeb57abd4a9cd923d3e272d33989263d2',
  'tiny alone mcp-abap://guide/tool/DebugCreateWatchpoint':
    '80f4e7c9f07a2801616437e0700c475dbcbca93746158e0b04972c03a56fc87d',
  'tiny alone mcp-abap://guide/tool/DebugListWatchpoints':
    '419e0a7b96a6a7e1a31d0ffc4cd786e4236cc1758a818a5aaffc5daa6b6e0cdf',
  'tiny alone mcp-abap://guide/tool/DebugDeleteWatchpoint':
    'ce477dc18714e9270c91417d3e69c240886c11d03fc0d2ab9e74df3e2966d5ab',
  'tiny alone mcp-abap://guide/tool/DebugGetMemorySizes':
    '7a5ac63d955ef3ccfc0638e85c8e663b29a24838c0592ae2df38e8c04708579a',
  'tiny alone mcp-abap://guide/tool/DebugCreateMemorySnapshot':
    '6bf3c3641c0b567ce8e52fb7c3d24a644b8082b741ddc8632b31e039843f2255',
  'tiny alone mcp-abap://guide/tool/DebugStop':
    'ed15bb3425e9bcbbee8e788fedf7a667bb238cf73a5442a8e6adb0db67c6d9a6',
  'tiny alone mcp-abap://guide/tool/AmdpDebugStart':
    '5d6ceb7072f4594ffc388974fce06e9498a3923b9a0dc7afd4d00a3697542bb7',
  'tiny alone mcp-abap://guide/tool/AmdpDebugSetBreakpoints':
    'f542ebfde0b583181a7b7af50c9e3c886d2800aca0a3a9896b2d32c489678a48',
  'tiny alone mcp-abap://guide/tool/AmdpDebugWait':
    '8ce99bc826216f1408be73003205e4d8066f8d090e7c657725a733a3d24b5a3f',
  'tiny alone mcp-abap://guide/tool/AmdpDebugStep':
    '5f294d4733de3ed424351655404f3ef2aae78c3d7b246de237c9019b5c45df59',
  'tiny alone mcp-abap://guide/tool/AmdpDebugGetTable':
    'e7ccb94d4071fe846c6c17e2e78bd01ac6b53d2ffc75da4a287f7529d877a4bd',
  'tiny alone mcp-abap://guide/tool/AmdpDebugCancel':
    '62f93f728517d9491acb11cb4fde25007e3dbd622660f43ac451d9425e40fffc',
  'tiny alone mcp-abap://guide/tool/AmdpDebugStop':
    'c916cfea9b9c6a82c1542c8cba7d5bbe537529cc15b1fca87388e702a2787aca',
  'tiny alone mcp-abap://guide/tool/MemorySnapshotList':
    '0251cb79c268da127990a606c6812de8f2cef60f2ed7e91845d91469c05bd7e1',
  'tiny alone mcp-abap://guide/tool/MemorySnapshotGet':
    '84257a6a38382e3fc5f624a049e242c802dbcbe7de74ca54171f8f216396fa6c',
  'tiny alone mcp-abap://guide/tool/MemorySnapshotDelta':
    'dba27dcca8f983e0bb1d8fb756caa04453aeab315bbf819d2aab719979d64305',
  'tiny alone mcp-abap://guide/tool/SearchObject':
    '71d4de518513933be41590a6da67311032acd6709fb3ee80246ccfde5133bf3e',
  'tiny alone mcp-abap://guide/tool/SearchSource':
    '2516fce6fd47f26d130cf98ec86bb15500610c601cf854106f21e0b23cb2e0e2',
  'tiny alone mcp-abap://guide/tool/GetObjectsList':
    'de7806c6d1eb311861685205cad4893a67603478c99672accbd552de92477514',
  'tiny alone mcp-abap://guide/tool/GetObjectsByType':
    'de4f783e1bb85936eb214e907823a9e4cd5bced1cd9ada9e5819e9d2f49ea105',
  'tiny alone mcp-abap://guide/tool/ListAbapGitRepos':
    'd06fae8029056ded9f95ae155b52d6b765c26772df5701d380275eff8db29c2e',
  'tiny alone mcp-abap://guide/tool/CheckAbapGitExternalRepo':
    '81b0c076e0b6b6c6b23cbcf675c79c9541d044814a0e71b20eb013ee2a91f26d',
  'tiny alone mcp-abap://guide/tool/GetAbapGitStaging':
    '17642d24fdac4570fcc77d3f89cfad255c0966c1c6bea95c60ce86493f320042',
  'tiny alone mcp-abap://guide/tool/CheckAbapGitRepo':
    '3fa8556c0560e86ad1dc76e08a68c7c175a407918f41a683be7ab69dd7e31339',
  'tiny alone mcp-abap://guide/tool/GetAbapGitFile':
    '19fafa7ac4d2db80ba8df39761b8db36b5c866361fb799068d69939d3a91ed6a',
  'tiny alone mcp-abap://guide/tool/LinkAbapGitRepo':
    '759f38aee3bcef2df9028ac1d0f54bff868b3ae4d7a2925dac5cd4abb691646c',
  'tiny alone mcp-abap://guide/tool/UnlinkAbapGitRepo':
    '2b546f2724dcc2b94ee93b34bfcba45699a5d7115dcf9c69ded0784a7a34caab',
  'tiny alone mcp-abap://guide/tool/PullAbapGitRepo':
    'c43f831567a64fbf9108aaec7b0b205f9562c82890701c255019f9362a00f491',
  'tiny alone mcp-abap://guide/tool/PushAbapGitRepo':
    'befba1fc38816937ad963dad3e8ae917e3346e1142af51bf291b17313eb97d7d',
  'tiny alone mcp-abap://guide/tool/SwitchAbapGitBranch':
    '4b1bb5f23e6686c2ec64265f7760a56c1786cfa14887598d9a4164cc2a761eb4',
  'tiny-ro library mcp-abap://guide/index':
    '6bcfca6707ae56bb8ff7d42edc3229b0f866d1fe557f4343b719a97e0f62a35f',
  'tiny-ro library mcp-abap://guide/scripts':
    '8cd6eed72d2ec538fca499e16e4b04e10a8a96e15d8069e0dbd98d3933afe625',
  'tiny-ro library mcp-abap://guide/tool-search':
    'f8ef0dda30efbe809aa28baba0e0f3e8f9f1df9f95f27509ccd290cfe8a842c9',
  'tiny-ro library mcp-abap://guide/tools/class-interface':
    '4dc6c4d6105ad06415793e14a7a94a590516da2c5abd3c78eb863697b386d3d1',
  'tiny-ro library mcp-abap://guide/tools/program-include':
    '5a13ab55b5d652fe5a4ac2575860b3d1149a99ec1c9d5950a0b726e272ba7fd1',
  'tiny-ro library mcp-abap://guide/tools/function':
    'e2c932c01127ac3ed341ebd55ae00d14e2fa9205437de8bb3831417cb74d418e',
  'tiny-ro library mcp-abap://guide/tools/cds':
    'dc2bb183c744835fa306909b8ce2a84812a391fc390becd1ca0402d98a6e8455',
  'tiny-ro library mcp-abap://guide/tools/ddic':
    'ee7130f6f59e5818aaaaff326204680b857c29a4ba506c0a7d37abb4f16e5e24',
  'tiny-ro library mcp-abap://guide/tools/rap':
    '2ea875575259e4cf36b574409c38d741adaa08c85f081c818cbd0c7d3f82be9d',
  'tiny-ro library mcp-abap://guide/tools/package':
    'c7bf6d2024c46c896b792be2cea71709df5754e2986ffbdff87784690a807850',
  'tiny-ro library mcp-abap://guide/tools/transport':
    '9998755319fff5f1be08e597d80ac5339a2bf7ea982af9084bd85256d88b94c4',
  'tiny-ro library mcp-abap://guide/tools/search':
    '8c6ad6d036dce76eb6b7f9791a8d639b2afa3046c46d41618020c9f714fd1b0d',
  'tiny-ro library mcp-abap://guide/tools/debugger':
    '6700de63e3b00abf7fe46a91b0d339683e82292d6736ca9038a2b4c69e78aa38',
  'tiny-ro library mcp-abap://guide/tools/runtime-trace':
    'd5297b3ee09f872162fca842afa5b3176cb0a0ebe99fe0134cadf84f482463e3',
  'tiny-ro library mcp-abap://guide/tools/scripts-resources':
    '48e2e6ef15e69cb4ecded12f79d06fdfd18ed0133985d65dda0476f2d89a2404',
  'tiny-ro library mcp-abap://guide/usecase/analytics/explain-report':
    'e2628fd714f44655bc84e289fe4b46389dd01b187cc58eac9773dad333af897a',
  'tiny-ro library mcp-abap://guide/usecase/analytics/change-impact':
    'f46392af38806de3ef8e940649ae0dffda9ea78ab2ab8a31e8f8f202d97d886d',
  'tiny-ro library mcp-abap://guide/usecase/analytics/find-usages':
    'fcc20fa912ad79501d08f103f35720d7c2fe7cd40061efc8b7654b9f27eb1f62',
  'tiny-ro library mcp-abap://guide/usecase/analytics/document-development':
    '49dfcc5cff1e2d29f019952dc607eb64ab439c40bf8101492cd31bbb969e8136',
  'tiny-ro library mcp-abap://guide/usecase/support/dump-analysis':
    '5081beeef6ce98fc9c1b55c2158d74dc00b61ae76881ef782ef22a2dcb2f6bac',
  'tiny-ro library mcp-abap://guide/tool/GetPackageContents':
    '818acaaaae67123e891f5c0a4906d28af833e4c3fa5e6b7c183510250280d62f',
  'tiny-ro library mcp-abap://guide/tool/GetInclude':
    '843c775fc49c520716e66d4a3a44a123d551873ccb101d97ddef55e5e78e7cb3',
  'tiny-ro library mcp-abap://guide/tool/GetIncludesList':
    'd5f405d55256564cccd4bc08f1b75a8a4116b15ac07441ade75f455cf14ae089',
  'tiny-ro library mcp-abap://guide/tool/GetMainPrograms':
    '8077563085586fc2c3cc6e36f2a0665b732dbb31b5a9b621e35e3c1d7ef646a0',
  'tiny-ro library mcp-abap://guide/tool/GetTypeGroup':
    'f8fbca9e191f17df5eeaed2f921e659fd89a0ecb478cae3d42f0d4798168564d',
  'tiny-ro library mcp-abap://guide/tool/GetEnhancements':
    'fd646e12a9ede1a54dd60609935bbcc9379ea61d81f88703632342c8c69b6ab3',
  'tiny-ro library mcp-abap://guide/tool/GetEnhancementSpot':
    '595d66704567dc1f42014b8846e44baf85f0036420d18d41195614d681f3c16b',
  'tiny-ro library mcp-abap://guide/tool/GetEnhancementImpl':
    '6c6ed65b4ea3f8e82185788d90317242e72632c89283de20e5d79c142c61d473',
  'tiny-ro library mcp-abap://guide/tool/GetTransport':
    'e5a541b10408a69b98bf4f21764c4b0f54b014e160440a398aa31ffaa0a2cb24',
  'tiny-ro library mcp-abap://guide/tool/ListTransports':
    'b9ee2cf6324e8ba68c82e614e373395e8c5010410a25e14ebf137c823b0c20ef',
  'tiny-ro library mcp-abap://guide/tool/ReadTransportObjects':
    '80dabdbdd2acaeca2a3d67c59f3e2083f2042a533b1be49c5dd76eac531d0cd8',
  'tiny-ro library mcp-abap://guide/tool/ReadTransportActionLog':
    'a6740d825f3cf1132cd6a4c63266902cc3d187ee532a7d10d0bf757366a121a8',
  'tiny-ro library mcp-abap://guide/tool/GetStructuresList':
    '6b2f5e90afc8e62195e91d42c24c63c291dea4a1af517b7e41a124b7b17907d3',
  'tiny-ro library mcp-abap://guide/tool/GetObjectVersions':
    '898920ed556ef39f60cba4c02516fb7bc339a931f1aa81a2011768ca0a17d640',
  'tiny-ro library mcp-abap://guide/tool/GetObjectDraft':
    '53e06491dbf34ea639ac4d2bc6388e196405956fa4c72367ce714d42713f416e',
  'tiny-ro library mcp-abap://guide/tool/GetObjectVersionSource':
    'b86b25005ae6fda0e89bed09190bcde6cbf8fbcb3a73f40494e2cb45b919f7ad',
  'tiny-ro library mcp-abap://guide/tool/GetObjectVersionDiff':
    'cbda13a9f5cf1cce9ed19c653671b21690cc76d1a967c9027eddbb5be2a0f3cb',
  'tiny-ro library mcp-abap://guide/tool/ListFunctionGroupIncludes':
    'dc0f31c3c3975d2507a016eca4e0833da8574aa19b312e84fb0aab5fc77ac504',
  'tiny-ro library mcp-abap://guide/tool/ListFunctionModules':
    '326fe104216deef260f3e4312d3bb978ad762a9c5d876feafbe0dad1995a5e2f',
  'tiny-ro library mcp-abap://guide/tool/GetBehaviorDefinition':
    'cbf189c70065a28c5ba72e14b60e3e39105b2e1d7e012d20d1dcb78e6f1e74c0',
  'tiny-ro library mcp-abap://guide/tool/GetBehaviorImplementation':
    '85a9205eccda07e8bd4518ced588d020d8a03d76d4f6d980d391128002570304',
  'tiny-ro library mcp-abap://guide/tool/GetClass':
    '9a6235d2a1233361212100100c5076f425a1c47813f2e93a53c26f3b66f36014',
  'tiny-ro library mcp-abap://guide/tool/GetLocalDefinitions':
    '5e93423ab0e3ee9690f08e8950a0a51838af0069a36b27236ee011d4b8a4513b',
  'tiny-ro library mcp-abap://guide/tool/GetLocalTypes':
    '0a4638c0939c2ea9edb17c000b1955249b146914e77fed0a22edc55e0c597ade',
  'tiny-ro library mcp-abap://guide/tool/GetLocalMacros':
    '3e819809a6a75f0e54e37801db969fc9641bf10cbf0ce350433f94f947f1ebfa',
  'tiny-ro library mcp-abap://guide/tool/GetLocalTestClass':
    '293ce03ec60e0ad48412a62ad066f8dcd3627f439f11ba8bf460e1b35f271aa5',
  'tiny-ro library mcp-abap://guide/tool/GetDataElement':
    '71b786c44d609f2dad79f3ff5da2a0fb20dca13c245a1ae19a260c912a9b39e1',
  'tiny-ro library mcp-abap://guide/tool/GetDdl':
    '265850b037d4a7d6d9885d076ea5ce06944f36c4692471c9acbc889fd0d1407d',
  'tiny-ro library mcp-abap://guide/tool/GetDomain':
    'b1a8f3cf957598cde10a7572ec5195bdfaef081d5cbfb51109ee56483fcac66d',
  'tiny-ro library mcp-abap://guide/tool/GetTableSettings':
    '1f6f9eea317c2ddc1f418e1f166f707446b1e42fa2b30cbf5671b899f47fa87a',
  'tiny-ro library mcp-abap://guide/tool/GetDdicFields':
    'b8d758d02929f08d2d12c68bc134a158aa3d9aeb5c63a0ee033b9fb627ed2020',
  'tiny-ro library mcp-abap://guide/tool/GetTableType':
    'f70280ae26d8952f91dc1a409d188b02bae7fad56b49a5848bb194707f6f7801',
  'tiny-ro library mcp-abap://guide/tool/GetTextElements':
    'a9dc83b450195f4e04949d7857e5e8b97ce05b1f4d161a2517a279b1731af6e0',
  'tiny-ro library mcp-abap://guide/tool/GetFunctionGroup':
    'd8978b3b9129bddd1a5a45a62ae0db7a6007fbdca03fc6b136b29558a64ee784',
  'tiny-ro library mcp-abap://guide/tool/GetFunctionInclude':
    '55cb82c3446caa8ddf895cbfa547867ad9c415658a934e310ffaee9d288cafff',
  'tiny-ro library mcp-abap://guide/tool/GetFunctionModule':
    'dca7913afb5869e1ac8f8a586cb9da92164b3e3ab963c4a9c9ba90a4fcc06177',
  'tiny-ro library mcp-abap://guide/tool/GetInterface':
    '8a0d1e1553186db41b75f97160442993e5cc523965ecf1a882439c15c9e0c3e0',
  'tiny-ro library mcp-abap://guide/tool/GetMessageClass':
    'c00044f288e909630fac4c6c398f8d18df15ac415275be68c849ee46e7eb2a0e',
  'tiny-ro library mcp-abap://guide/tool/GetMessageClassMessage':
    'b2115a9ff5a6a8894c5874e9bb6c2ecdae9076ecd64497ca7d78076ed5579210',
  'tiny-ro library mcp-abap://guide/tool/GetMetadataExtension':
    '96017fc9e0fd6abcd226bd4e7d8f7a4a57ade85d3345e6551e4b1f1e075a584b',
  'tiny-ro library mcp-abap://guide/tool/GetPackage':
    '2d70ffc884225f5e663951dc56073d1742fd15ef53a2d0d724174ca46e79397c',
  'tiny-ro library mcp-abap://guide/tool/GetProgram':
    'b8832061b53cfa6b5c16ca9151c9383486e11752b9f1694c8551509ed611b444',
  'tiny-ro library mcp-abap://guide/tool/GetServiceBinding':
    '006975d18a499434c7e5a1aff57e88fd08531d263a49050f15b8f4562fb249a0',
  'tiny-ro library mcp-abap://guide/tool/GetServiceDefinition':
    '9cb3bcab2cc42e20409aae00370504d7fda541a2e9083a76d5492096375aa859',
  'tiny-ro library mcp-abap://guide/tool/GetStructure':
    '0befdb0c57cd7ff45a35d248a6fb584f35a20ab539cc4c93615fbcfcc2b1a40c',
  'tiny-ro library mcp-abap://guide/tool/GetTable':
    'fb20868fd3b3ad2ff3c3790085b9c196a42d3efc39be0e5f6cceeca877f54def',
  'tiny-ro library mcp-abap://guide/tool/GetUnitTestResult':
    '29b5139da8e17e972411d50dfd0cb056cd181e5df595098958588c74fdb76023',
  'tiny-ro library mcp-abap://guide/tool/CheckBehaviorDefinition':
    'd69cfefaf5db8abeacf81066a95afc67761767b8c9102cf8dccc607e1eb4d80f',
  'tiny-ro library mcp-abap://guide/tool/CheckClass':
    '78e62622ea1a12783d2bd02c78168578b2b0ad92871eecec6cd615fe6770080c',
  'tiny-ro library mcp-abap://guide/tool/CheckDataElement':
    'cdada196ec869e4487dc01f0a26bcf1c8927383990dcb00b275069501c146751',
  'tiny-ro library mcp-abap://guide/tool/CheckDdl':
    '742317d77c4661e160b7c7dce21a2866db0b37a64a6fa38c4a321b05ff0300f4',
  'tiny-ro library mcp-abap://guide/tool/CheckMetadataExtension':
    'd079def726598dfb73a5629188e539800ab3dec01fe681a40dbfa509487dc5ef',
  'tiny-ro library mcp-abap://guide/tool/CheckDomain':
    'df3e431f23747dc8782bad0484bcd5c698a0ef56eeda754f64b301b22ee96ef7',
  'tiny-ro library mcp-abap://guide/tool/CheckFunctionGroup':
    '848fb3ef13f275daad5b17d0ef54efc7bc1fda0a28518deecc0c257438967d26',
  'tiny-ro library mcp-abap://guide/tool/CheckFunctionModule':
    '95dcad39f958d42f04145dfc3eec655eafaa79b891eb8bff51c460f6f5bf6d30',
  'tiny-ro library mcp-abap://guide/tool/CheckInterface':
    'ff38956ca85dfc587c161e00b0e86c398fbe854290b816b1a4329d9100eadbd5',
  'tiny-ro library mcp-abap://guide/tool/CheckPackage':
    'fdd5740ba15bdea97beaef761aeb1203149c295bce16500b03e11f5c675ee580',
  'tiny-ro library mcp-abap://guide/tool/CheckProgram':
    'df9e42d8a61bc9dab858cd59b8db935abbfd36c8fcc226f58069b7ddb22ce037',
  'tiny-ro library mcp-abap://guide/tool/CheckStructure':
    '8b3b0ac695991ecff9061e4133a61fb220a3c2641a7bc1ee473fcbf72392edbf',
  'tiny-ro library mcp-abap://guide/tool/CheckTable':
    'a453f243d45ef07ff0e6c4ede82b13b8657745d7c5a775cc6db224ef88064237',
  'tiny-ro library mcp-abap://guide/tool/CheckTableType':
    '203d72779d71062ad60ca8949de3a1a24dd79f8db1367630437a2fb43fcd37ca',
  'tiny-ro library mcp-abap://guide/tool/ListServiceBindingTypes':
    '7970bacfbd2ea3da076c1c536d013425447681ee0dd55a89818e5996c039c1b1',
  'tiny-ro library mcp-abap://guide/tool/ValidateServiceBinding':
    'b36a1775baac3eaab4950fb73216b1eb39f0c20819c36eaef04a154a9ef356be',
  'tiny-ro library mcp-abap://guide/tool/GetClassVersions':
    'de34d0db2e8747fa272cbc4666633d8f05524e1573d6f08baf34ffc7b307c801',
  'tiny-ro library mcp-abap://guide/tool/GetClassVersionSource':
    '2f82ba91f8e9df7467171fca91b1d36a686e018603dfa6d4c26836d5a4bad911',
  'tiny-ro library mcp-abap://guide/tool/GetClassVersionDiff':
    'c6b13755bde527a0cc95555c15f8331a28e4e71a5a7a6c46b860990989a6c9da',
  'tiny-ro library mcp-abap://guide/tool/GetProgramVersions':
    '0570750f76a76287ca66b4b65cda2bc9398e90e0511552a1f0e2017731210247',
  'tiny-ro library mcp-abap://guide/tool/GetProgramVersionSource':
    'cbb73759cab4b625cc58ea22b08191dfd03489c94f9aae785d0a6fecc23839e5',
  'tiny-ro library mcp-abap://guide/tool/GetProgramVersionDiff':
    '3827ce68b8bf69c0899bceea93de52c0f71f4e40b618411647f90b516f5b6753',
  'tiny-ro library mcp-abap://guide/tool/GetInterfaceVersions':
    '736b2c3f5e085fcdf674d8d26b26870f40acc5b40375706d015a3fb26c86c90e',
  'tiny-ro library mcp-abap://guide/tool/GetInterfaceVersionSource':
    '0b3020ee19ff3a1e91f13a9ff0522c3f9387c71c46d759b8649a3dd6e68a6469',
  'tiny-ro library mcp-abap://guide/tool/GetInterfaceVersionDiff':
    '2c8b714e2825c64cd444957d4007b4f9d88211974be6c1b95c3636a6986edeea',
  'tiny-ro library mcp-abap://guide/tool/GetFunctionModuleVersions':
    'f20e422244cca37e7e61c7508d1734dd270a6f618d2ac6febf4e162fbe97568f',
  'tiny-ro library mcp-abap://guide/tool/GetFunctionModuleVersionSource':
    'd4ee4cf1e7d407e09e3bce2b83db3e8817ef99f3bcccfa9a5a6a37560b6765e8',
  'tiny-ro library mcp-abap://guide/tool/GetFunctionModuleVersionDiff':
    '97defb2cd1fd44b822a2f051790279723c85f5d5e445130e7511c42b64705fc0',
  'tiny-ro library mcp-abap://guide/tool/GetTableVersions':
    '54014316564afb45258badf6fcf683d3f3337d8747bd55bcb5ac1a89555a4226',
  'tiny-ro library mcp-abap://guide/tool/GetTableVersionSource':
    '89b756174e312efecc34d2bfa09a85d8d1dfd0cc6e73148f0ed681ae02035f23',
  'tiny-ro library mcp-abap://guide/tool/GetTableVersionDiff':
    '9d31b57165f51a37949767bbfa57c2c13a3cddfffa4e3533ef494894401e21ad',
  'tiny-ro library mcp-abap://guide/tool/GetStructureVersions':
    'b77a4624000552714f26dbb50d4fd87ad63cb7aa5082c6e4a6696dcf7af2476b',
  'tiny-ro library mcp-abap://guide/tool/GetStructureVersionSource':
    'd5db9b588e92124a83182e1e5b2fab9ed8f5a16445d915e48589236af05113c0',
  'tiny-ro library mcp-abap://guide/tool/GetStructureVersionDiff':
    '2edf488141ba97d4eb2377810b5c9e9a8bc68f912a1d619f6341a262e5f8664a',
  'tiny-ro library mcp-abap://guide/tool/GetDdlVersions':
    '77110a47e7c32036cc745adc0a3c90999edb3bfc08e933d65f6bb341ec025e8e',
  'tiny-ro library mcp-abap://guide/tool/GetDdlVersionSource':
    '33e0bb70c0d624ae46c33214405f1f191cee52eeeda14e1215cc7a9699e774d4',
  'tiny-ro library mcp-abap://guide/tool/GetDdlVersionDiff':
    '43b7cecf6fac40d9382d06c41de583e3e3e884660e754a7daeff99df9f15df23',
  'tiny-ro library mcp-abap://guide/tool/GetBehaviorDefinitionVersions':
    '9f19c992ccdb35a2af440735f3d97cd07f621b74c05cd885991bf5667c1eadbb',
  'tiny-ro library mcp-abap://guide/tool/GetBehaviorDefinitionVersionSource':
    '04c719dba2b663cd8d0ce8fdae515ad9d16b5d02297a5a15f0f5344533a803c7',
  'tiny-ro library mcp-abap://guide/tool/GetBehaviorDefinitionVersionDiff':
    '8c90b8ab7297cc3896b6dfba054834d21909c72164ea5aeaf5e70e9c1e2299d4',
  'tiny-ro library mcp-abap://guide/tool/GetMetadataExtensionVersions':
    'eaa6a61033e7cc8be8e64673e17a31f7808abf2bbecf576eeed2e27bea6f0b6b',
  'tiny-ro library mcp-abap://guide/tool/GetMetadataExtensionVersionSource':
    'bc15f7c3345f0d9b382579348dad65beaf20fcdc7e3cd10e7c8eadf098c07c2f',
  'tiny-ro library mcp-abap://guide/tool/GetMetadataExtensionVersionDiff':
    '78832a2e640e630cfc337e6892d3657843a10204f626a9f071aa606eb27f254d',
  'tiny-ro library mcp-abap://guide/tool/GetTypeGroupVersions':
    '00758c1c9b6b49c57e238278dcd16c099c013ac2016782c48cb32b75d19245cc',
  'tiny-ro library mcp-abap://guide/tool/GetTypeGroupVersionSource':
    '5c6e283c90326f8da29351cbd168dd75bb469fb2d28e10fa4474fd8223b19f38',
  'tiny-ro library mcp-abap://guide/tool/GetTypeGroupVersionDiff':
    'bcf460213550de968088af42d3e255c1e498919cc113c05aae56cae1469f78de',
  'tiny-ro library mcp-abap://guide/tool/GetTableTypeVersions':
    '1429a9e2e14493f25b142d94ce68d29f91df0d0ab19815749620b17c9a8e91e0',
  'tiny-ro library mcp-abap://guide/tool/MemorySnapshotList':
    '0251cb79c268da127990a606c6812de8f2cef60f2ed7e91845d91469c05bd7e1',
  'tiny-ro library mcp-abap://guide/tool/MemorySnapshotGet':
    '84257a6a38382e3fc5f624a049e242c802dbcbe7de74ca54171f8f216396fa6c',
  'tiny-ro library mcp-abap://guide/tool/MemorySnapshotDelta':
    'dba27dcca8f983e0bb1d8fb756caa04453aeab315bbf819d2aab719979d64305',
  'tiny-ro library mcp-abap://guide/tool/GetServiceBindingPreviewUrl':
    '6ee04e106331c6bfe4ff69a76399db537d482e3ce8596f78f0c460e895ece81a',
  'tiny-ro library mcp-abap://guide/tool/GetTypeInfo':
    '6a767a5d44f29b1ed77ceade5d0ec788b250e0e872d3454ea20c697c3ad7ddc2',
  'tiny-ro library mcp-abap://guide/tool/GetTransaction':
    'ee54efad786e439d0863af00a30b1d37854524085990473875af290fc55d280a',
  'tiny-ro library mcp-abap://guide/tool/RuntimeListProfilerTraceFiles':
    'f06bc46731fdd74318bea63995ac31569db945686e65ceb42f3fa10de1b877a4',
  'tiny-ro library mcp-abap://guide/tool/RuntimeGetProfilerTraceData':
    '9b21bacad885bd16185a0d9586c04ac14e3e998dfa5d4fbdf5be0d3f5b4b3a81',
  'tiny-ro library mcp-abap://guide/tool/RuntimeGetDumpById':
    '501d16a896db79e5d8771959936789e18bce571ac4a00ad9ecc09f964bd45b3b',
  'tiny-ro library mcp-abap://guide/tool/RunATC':
    '81967feaa10a66036e3a284d3b51677a0dd769cb971a0b53f5c04d97a73427bf',
  'tiny-ro library mcp-abap://guide/tool/GetATCRunStatus':
    'b8025ae648fb8859ed6f8f466630c99f12d18694797703a6ca6a7ebcc0c6086b',
  'tiny-ro library mcp-abap://guide/tool/GetATCFindings':
    'dce3eb9066286ba952f7618ad9c3a086dc30beb2bf73b44e5c1abc22d0f26f0c',
  'tiny-ro library mcp-abap://guide/tool/ListATCResults':
    'c2c10c420f2cf5af9956c858efd33960e6d29c064fb6336ef097c4c31fff6405',
  'tiny-ro library mcp-abap://guide/tool/GetATCResult':
    '942675dcf4c632a552ac8501ccdf30dc45fa3f298b1759d0daf47e1c5836c657',
  'tiny-ro library mcp-abap://guide/tool/RuntimeAnalyzeProfilerTrace':
    '7ff05862b4066c83605c63723edde1c970fc196db42b92f53c7ab9a1d59b9f44',
  'tiny-ro library mcp-abap://guide/tool/RuntimeListFeeds':
    'c1114a511a039f262814ca6d992638bb377d34ee074367af650d475b7ed44270',
  'tiny-ro library mcp-abap://guide/tool/GetAbapKeywordDocumentation':
    'f8f06e809b0074c29cceeecf247bd452381fce4acde10c00bf6052249f77d87e',
  'tiny-ro library mcp-abap://guide/tool/RuntimeListSystemMessages':
    'a0a23920de409125be481d186326cdeedb3547ce44926b6363126a342439534f',
  'tiny-ro library mcp-abap://guide/tool/RuntimeGetGatewayErrorLog':
    'fefc92b5bda6535b7e4aa0b95d44960da75e96c8804a0273692e22d720489086',
  'tiny-ro library mcp-abap://guide/tool/GetWhereUsed':
    '8e6d0d35184d5db98fa1ee4c24921f1a8d8d843d9ed8037e182335ad7a892a89',
  'tiny-ro library mcp-abap://guide/tool/GetObjectInfo':
    'b80841ab3176a376fbf1438a8ca93894e171302dbfb765226f6d360ac7ceeb72',
  'tiny-ro library mcp-abap://guide/tool/GetInactiveObjects':
    'de0e1150995fa60bcc695dba56067f26944e0f89074179e13d137b974b03dfc1',
  'tiny-ro library mcp-abap://guide/tool/GetAdtTypes':
    '7aa8e48599af6de13d25510ff61996e7c750772728ff69b89c736723433cfea5',
  'tiny-ro library mcp-abap://guide/tool/GetObjectStructure':
    'd0d72582af65d8be9495ee594a62ea9ea03faafbc872189637e29b7fefcff23e',
  'tiny-ro library mcp-abap://guide/tool/GetObjectOutline':
    '0da415097e95c5e0b5dd5b6db85697109e84a6d35098d0d2cdc8967cea6b9b8a',
  'tiny-ro library mcp-abap://guide/tool/GetSourcePart':
    '33264477dbabe47af60812a8a5fdf4d34a5a387c63db600272830261c9a1f3f1',
  'tiny-ro library mcp-abap://guide/tool/GetObjectNodeFromCache':
    'd25cdc3ed7c9d55d948260b1f7f62a365b4d1603f3f03a0fb92cfa4e2f594a81',
  'tiny-ro library mcp-abap://guide/tool/DescribeByList':
    '4c165b9f0c1dc9d492353173bcd26cc8eea7c7c7c6a188825db7840d1b1f9905',
  'tiny-ro library mcp-abap://guide/tool/GetPackageTree':
    'f31f7a085321fa057b3cf311bd59ebda35ece20e911adf9e2d9af993743dd2e3',
  'tiny-ro library mcp-abap://guide/tool/GetTableContents':
    '0e1e2759118eb97459ee894cb64bfacabfa501c3d19739bd090963334e39f6aa',
  'tiny-ro library mcp-abap://guide/tool/GetSqlQuery':
    '2a7f90ed183c635a522b42314ccb9da811834c20bbf152f1f4c39f8eb534059f',
  'tiny-ro library mcp-abap://guide/tool/SearchObject':
    '71d4de518513933be41590a6da67311032acd6709fb3ee80246ccfde5133bf3e',
  'tiny-ro library mcp-abap://guide/tool/SearchSource':
    '2516fce6fd47f26d130cf98ec86bb15500610c601cf854106f21e0b23cb2e0e2',
  'tiny-ro library mcp-abap://guide/tool/GetObjectsList':
    'de7806c6d1eb311861685205cad4893a67603478c99672accbd552de92477514',
  'tiny-ro library mcp-abap://guide/tool/GetObjectsByType':
    'de4f783e1bb85936eb214e907823a9e4cd5bced1cd9ada9e5819e9d2f49ea105',
  'tiny-ro library mcp-abap://guide/tool/ListAbapGitRepos':
    'd06fae8029056ded9f95ae155b52d6b765c26772df5701d380275eff8db29c2e',
  'tiny-ro library mcp-abap://guide/tool/CheckAbapGitExternalRepo':
    '81b0c076e0b6b6c6b23cbcf675c79c9541d044814a0e71b20eb013ee2a91f26d',
  'tiny-ro library mcp-abap://guide/tool/GetAbapGitStaging':
    '17642d24fdac4570fcc77d3f89cfad255c0966c1c6bea95c60ce86493f320042',
  'tiny-ro library mcp-abap://guide/tool/CheckAbapGitRepo':
    '3fa8556c0560e86ad1dc76e08a68c7c175a407918f41a683be7ab69dd7e31339',
  'tiny-ro library mcp-abap://guide/tool/GetAbapGitFile':
    '19fafa7ac4d2db80ba8df39761b8db36b5c866361fb799068d69939d3a91ed6a',
  'tiny-ro alone mcp-abap://guide/index':
    '3e01e2281377c34ddd43c318b8d109bccce0a1e323cc186481d147a0d0ae6ee5',
  'tiny-ro alone mcp-abap://guide/scripts':
    '2a385d0aaabd5eaf4d4844f70d9798ec07ffd9af6a9689454c0d19ad0d7f2d18',
  'tiny-ro alone mcp-abap://guide/tool-search':
    'f8ef0dda30efbe809aa28baba0e0f3e8f9f1df9f95f27509ccd290cfe8a842c9',
  'tiny-ro alone mcp-abap://guide/tools/class-interface':
    '4dc6c4d6105ad06415793e14a7a94a590516da2c5abd3c78eb863697b386d3d1',
  'tiny-ro alone mcp-abap://guide/tools/program-include':
    '5a13ab55b5d652fe5a4ac2575860b3d1149a99ec1c9d5950a0b726e272ba7fd1',
  'tiny-ro alone mcp-abap://guide/tools/function':
    'e2c932c01127ac3ed341ebd55ae00d14e2fa9205437de8bb3831417cb74d418e',
  'tiny-ro alone mcp-abap://guide/tools/cds':
    'dc2bb183c744835fa306909b8ce2a84812a391fc390becd1ca0402d98a6e8455',
  'tiny-ro alone mcp-abap://guide/tools/ddic':
    'ee7130f6f59e5818aaaaff326204680b857c29a4ba506c0a7d37abb4f16e5e24',
  'tiny-ro alone mcp-abap://guide/tools/rap':
    '2ea875575259e4cf36b574409c38d741adaa08c85f081c818cbd0c7d3f82be9d',
  'tiny-ro alone mcp-abap://guide/tools/package':
    'c7bf6d2024c46c896b792be2cea71709df5754e2986ffbdff87784690a807850',
  'tiny-ro alone mcp-abap://guide/tools/transport':
    '9998755319fff5f1be08e597d80ac5339a2bf7ea982af9084bd85256d88b94c4',
  'tiny-ro alone mcp-abap://guide/tools/search':
    '8c6ad6d036dce76eb6b7f9791a8d639b2afa3046c46d41618020c9f714fd1b0d',
  'tiny-ro alone mcp-abap://guide/tools/debugger':
    '6700de63e3b00abf7fe46a91b0d339683e82292d6736ca9038a2b4c69e78aa38',
  'tiny-ro alone mcp-abap://guide/tools/runtime-trace':
    'd5297b3ee09f872162fca842afa5b3176cb0a0ebe99fe0134cadf84f482463e3',
  'tiny-ro alone mcp-abap://guide/tools/scripts-resources':
    '48e2e6ef15e69cb4ecded12f79d06fdfd18ed0133985d65dda0476f2d89a2404',
  'tiny-ro alone mcp-abap://guide/usecase/analytics/explain-report':
    '7e8f76d07896549a320dfd4e0eeeaf02bd4c68ab2006a4254fc70b270549b738',
  'tiny-ro alone mcp-abap://guide/usecase/analytics/change-impact':
    '68e1d1035cfe6382869799ef637aac92ef8c001a400ac8e9dbfd135609da902a',
  'tiny-ro alone mcp-abap://guide/usecase/analytics/find-usages':
    '2c865ab5c040462aab823ea056c351bbab0eb06ab06f886224c9ca0be06b5263',
  'tiny-ro alone mcp-abap://guide/usecase/analytics/document-development':
    '6483ff070328ed7840a1849f6b1e3a3b26a47de5a82a9ec02cd5bf26b5971c78',
  'tiny-ro alone mcp-abap://guide/usecase/support/dump-analysis':
    'cd73e9b358be352d4e2e4f304ec080d5125574600edb4c73754615896c211ea4',
  'tiny-ro alone mcp-abap://guide/tool/GetPackageContents':
    '818acaaaae67123e891f5c0a4906d28af833e4c3fa5e6b7c183510250280d62f',
  'tiny-ro alone mcp-abap://guide/tool/GetInclude':
    '843c775fc49c520716e66d4a3a44a123d551873ccb101d97ddef55e5e78e7cb3',
  'tiny-ro alone mcp-abap://guide/tool/GetIncludesList':
    'd5f405d55256564cccd4bc08f1b75a8a4116b15ac07441ade75f455cf14ae089',
  'tiny-ro alone mcp-abap://guide/tool/GetMainPrograms':
    '8077563085586fc2c3cc6e36f2a0665b732dbb31b5a9b621e35e3c1d7ef646a0',
  'tiny-ro alone mcp-abap://guide/tool/GetTypeGroup':
    'f8fbca9e191f17df5eeaed2f921e659fd89a0ecb478cae3d42f0d4798168564d',
  'tiny-ro alone mcp-abap://guide/tool/GetEnhancements':
    'fd646e12a9ede1a54dd60609935bbcc9379ea61d81f88703632342c8c69b6ab3',
  'tiny-ro alone mcp-abap://guide/tool/GetEnhancementSpot':
    '595d66704567dc1f42014b8846e44baf85f0036420d18d41195614d681f3c16b',
  'tiny-ro alone mcp-abap://guide/tool/GetEnhancementImpl':
    '6c6ed65b4ea3f8e82185788d90317242e72632c89283de20e5d79c142c61d473',
  'tiny-ro alone mcp-abap://guide/tool/GetTransport':
    'e5a541b10408a69b98bf4f21764c4b0f54b014e160440a398aa31ffaa0a2cb24',
  'tiny-ro alone mcp-abap://guide/tool/ListTransports':
    'b9ee2cf6324e8ba68c82e614e373395e8c5010410a25e14ebf137c823b0c20ef',
  'tiny-ro alone mcp-abap://guide/tool/ReadTransportObjects':
    '80dabdbdd2acaeca2a3d67c59f3e2083f2042a533b1be49c5dd76eac531d0cd8',
  'tiny-ro alone mcp-abap://guide/tool/ReadTransportActionLog':
    'a6740d825f3cf1132cd6a4c63266902cc3d187ee532a7d10d0bf757366a121a8',
  'tiny-ro alone mcp-abap://guide/tool/GetStructuresList':
    '6b2f5e90afc8e62195e91d42c24c63c291dea4a1af517b7e41a124b7b17907d3',
  'tiny-ro alone mcp-abap://guide/tool/GetObjectVersions':
    '898920ed556ef39f60cba4c02516fb7bc339a931f1aa81a2011768ca0a17d640',
  'tiny-ro alone mcp-abap://guide/tool/GetObjectDraft':
    '53e06491dbf34ea639ac4d2bc6388e196405956fa4c72367ce714d42713f416e',
  'tiny-ro alone mcp-abap://guide/tool/GetObjectVersionSource':
    'b86b25005ae6fda0e89bed09190bcde6cbf8fbcb3a73f40494e2cb45b919f7ad',
  'tiny-ro alone mcp-abap://guide/tool/GetObjectVersionDiff':
    'cbda13a9f5cf1cce9ed19c653671b21690cc76d1a967c9027eddbb5be2a0f3cb',
  'tiny-ro alone mcp-abap://guide/tool/ListFunctionGroupIncludes':
    'dc0f31c3c3975d2507a016eca4e0833da8574aa19b312e84fb0aab5fc77ac504',
  'tiny-ro alone mcp-abap://guide/tool/ListFunctionModules':
    '326fe104216deef260f3e4312d3bb978ad762a9c5d876feafbe0dad1995a5e2f',
  'tiny-ro alone mcp-abap://guide/tool/GetBehaviorDefinition':
    'cbf189c70065a28c5ba72e14b60e3e39105b2e1d7e012d20d1dcb78e6f1e74c0',
  'tiny-ro alone mcp-abap://guide/tool/GetBehaviorImplementation':
    '85a9205eccda07e8bd4518ced588d020d8a03d76d4f6d980d391128002570304',
  'tiny-ro alone mcp-abap://guide/tool/GetClass':
    '9a6235d2a1233361212100100c5076f425a1c47813f2e93a53c26f3b66f36014',
  'tiny-ro alone mcp-abap://guide/tool/GetLocalDefinitions':
    '5e93423ab0e3ee9690f08e8950a0a51838af0069a36b27236ee011d4b8a4513b',
  'tiny-ro alone mcp-abap://guide/tool/GetLocalTypes':
    '0a4638c0939c2ea9edb17c000b1955249b146914e77fed0a22edc55e0c597ade',
  'tiny-ro alone mcp-abap://guide/tool/GetLocalMacros':
    '3e819809a6a75f0e54e37801db969fc9641bf10cbf0ce350433f94f947f1ebfa',
  'tiny-ro alone mcp-abap://guide/tool/GetLocalTestClass':
    '293ce03ec60e0ad48412a62ad066f8dcd3627f439f11ba8bf460e1b35f271aa5',
  'tiny-ro alone mcp-abap://guide/tool/GetDataElement':
    '71b786c44d609f2dad79f3ff5da2a0fb20dca13c245a1ae19a260c912a9b39e1',
  'tiny-ro alone mcp-abap://guide/tool/GetDdl':
    '265850b037d4a7d6d9885d076ea5ce06944f36c4692471c9acbc889fd0d1407d',
  'tiny-ro alone mcp-abap://guide/tool/GetDomain':
    'b1a8f3cf957598cde10a7572ec5195bdfaef081d5cbfb51109ee56483fcac66d',
  'tiny-ro alone mcp-abap://guide/tool/GetTableSettings':
    '1f6f9eea317c2ddc1f418e1f166f707446b1e42fa2b30cbf5671b899f47fa87a',
  'tiny-ro alone mcp-abap://guide/tool/GetDdicFields':
    'b8d758d02929f08d2d12c68bc134a158aa3d9aeb5c63a0ee033b9fb627ed2020',
  'tiny-ro alone mcp-abap://guide/tool/GetTableType':
    'f70280ae26d8952f91dc1a409d188b02bae7fad56b49a5848bb194707f6f7801',
  'tiny-ro alone mcp-abap://guide/tool/GetTextElements':
    'a9dc83b450195f4e04949d7857e5e8b97ce05b1f4d161a2517a279b1731af6e0',
  'tiny-ro alone mcp-abap://guide/tool/GetFunctionGroup':
    'd8978b3b9129bddd1a5a45a62ae0db7a6007fbdca03fc6b136b29558a64ee784',
  'tiny-ro alone mcp-abap://guide/tool/GetFunctionInclude':
    '55cb82c3446caa8ddf895cbfa547867ad9c415658a934e310ffaee9d288cafff',
  'tiny-ro alone mcp-abap://guide/tool/GetFunctionModule':
    'dca7913afb5869e1ac8f8a586cb9da92164b3e3ab963c4a9c9ba90a4fcc06177',
  'tiny-ro alone mcp-abap://guide/tool/GetInterface':
    '8a0d1e1553186db41b75f97160442993e5cc523965ecf1a882439c15c9e0c3e0',
  'tiny-ro alone mcp-abap://guide/tool/GetMessageClass':
    'c00044f288e909630fac4c6c398f8d18df15ac415275be68c849ee46e7eb2a0e',
  'tiny-ro alone mcp-abap://guide/tool/GetMessageClassMessage':
    'b2115a9ff5a6a8894c5874e9bb6c2ecdae9076ecd64497ca7d78076ed5579210',
  'tiny-ro alone mcp-abap://guide/tool/GetMetadataExtension':
    '96017fc9e0fd6abcd226bd4e7d8f7a4a57ade85d3345e6551e4b1f1e075a584b',
  'tiny-ro alone mcp-abap://guide/tool/GetPackage':
    '2d70ffc884225f5e663951dc56073d1742fd15ef53a2d0d724174ca46e79397c',
  'tiny-ro alone mcp-abap://guide/tool/GetProgram':
    'b8832061b53cfa6b5c16ca9151c9383486e11752b9f1694c8551509ed611b444',
  'tiny-ro alone mcp-abap://guide/tool/GetServiceBinding':
    '006975d18a499434c7e5a1aff57e88fd08531d263a49050f15b8f4562fb249a0',
  'tiny-ro alone mcp-abap://guide/tool/GetServiceDefinition':
    '9cb3bcab2cc42e20409aae00370504d7fda541a2e9083a76d5492096375aa859',
  'tiny-ro alone mcp-abap://guide/tool/GetStructure':
    '0befdb0c57cd7ff45a35d248a6fb584f35a20ab539cc4c93615fbcfcc2b1a40c',
  'tiny-ro alone mcp-abap://guide/tool/GetTable':
    'fb20868fd3b3ad2ff3c3790085b9c196a42d3efc39be0e5f6cceeca877f54def',
  'tiny-ro alone mcp-abap://guide/tool/GetUnitTestResult':
    '29b5139da8e17e972411d50dfd0cb056cd181e5df595098958588c74fdb76023',
  'tiny-ro alone mcp-abap://guide/tool/CheckBehaviorDefinition':
    'd69cfefaf5db8abeacf81066a95afc67761767b8c9102cf8dccc607e1eb4d80f',
  'tiny-ro alone mcp-abap://guide/tool/CheckClass':
    '78e62622ea1a12783d2bd02c78168578b2b0ad92871eecec6cd615fe6770080c',
  'tiny-ro alone mcp-abap://guide/tool/CheckDataElement':
    'cdada196ec869e4487dc01f0a26bcf1c8927383990dcb00b275069501c146751',
  'tiny-ro alone mcp-abap://guide/tool/CheckDdl':
    '742317d77c4661e160b7c7dce21a2866db0b37a64a6fa38c4a321b05ff0300f4',
  'tiny-ro alone mcp-abap://guide/tool/CheckMetadataExtension':
    'd079def726598dfb73a5629188e539800ab3dec01fe681a40dbfa509487dc5ef',
  'tiny-ro alone mcp-abap://guide/tool/CheckDomain':
    'df3e431f23747dc8782bad0484bcd5c698a0ef56eeda754f64b301b22ee96ef7',
  'tiny-ro alone mcp-abap://guide/tool/CheckFunctionGroup':
    '848fb3ef13f275daad5b17d0ef54efc7bc1fda0a28518deecc0c257438967d26',
  'tiny-ro alone mcp-abap://guide/tool/CheckFunctionModule':
    '95dcad39f958d42f04145dfc3eec655eafaa79b891eb8bff51c460f6f5bf6d30',
  'tiny-ro alone mcp-abap://guide/tool/CheckInterface':
    'ff38956ca85dfc587c161e00b0e86c398fbe854290b816b1a4329d9100eadbd5',
  'tiny-ro alone mcp-abap://guide/tool/CheckPackage':
    'fdd5740ba15bdea97beaef761aeb1203149c295bce16500b03e11f5c675ee580',
  'tiny-ro alone mcp-abap://guide/tool/CheckProgram':
    'df9e42d8a61bc9dab858cd59b8db935abbfd36c8fcc226f58069b7ddb22ce037',
  'tiny-ro alone mcp-abap://guide/tool/CheckStructure':
    '8b3b0ac695991ecff9061e4133a61fb220a3c2641a7bc1ee473fcbf72392edbf',
  'tiny-ro alone mcp-abap://guide/tool/CheckTable':
    'a453f243d45ef07ff0e6c4ede82b13b8657745d7c5a775cc6db224ef88064237',
  'tiny-ro alone mcp-abap://guide/tool/CheckTableType':
    '203d72779d71062ad60ca8949de3a1a24dd79f8db1367630437a2fb43fcd37ca',
  'tiny-ro alone mcp-abap://guide/tool/ListServiceBindingTypes':
    '7970bacfbd2ea3da076c1c536d013425447681ee0dd55a89818e5996c039c1b1',
  'tiny-ro alone mcp-abap://guide/tool/ValidateServiceBinding':
    'b36a1775baac3eaab4950fb73216b1eb39f0c20819c36eaef04a154a9ef356be',
  'tiny-ro alone mcp-abap://guide/tool/GetClassVersions':
    'de34d0db2e8747fa272cbc4666633d8f05524e1573d6f08baf34ffc7b307c801',
  'tiny-ro alone mcp-abap://guide/tool/GetClassVersionSource':
    '2f82ba91f8e9df7467171fca91b1d36a686e018603dfa6d4c26836d5a4bad911',
  'tiny-ro alone mcp-abap://guide/tool/GetClassVersionDiff':
    'c6b13755bde527a0cc95555c15f8331a28e4e71a5a7a6c46b860990989a6c9da',
  'tiny-ro alone mcp-abap://guide/tool/GetProgramVersions':
    '0570750f76a76287ca66b4b65cda2bc9398e90e0511552a1f0e2017731210247',
  'tiny-ro alone mcp-abap://guide/tool/GetProgramVersionSource':
    'cbb73759cab4b625cc58ea22b08191dfd03489c94f9aae785d0a6fecc23839e5',
  'tiny-ro alone mcp-abap://guide/tool/GetProgramVersionDiff':
    '3827ce68b8bf69c0899bceea93de52c0f71f4e40b618411647f90b516f5b6753',
  'tiny-ro alone mcp-abap://guide/tool/GetInterfaceVersions':
    '736b2c3f5e085fcdf674d8d26b26870f40acc5b40375706d015a3fb26c86c90e',
  'tiny-ro alone mcp-abap://guide/tool/GetInterfaceVersionSource':
    '0b3020ee19ff3a1e91f13a9ff0522c3f9387c71c46d759b8649a3dd6e68a6469',
  'tiny-ro alone mcp-abap://guide/tool/GetInterfaceVersionDiff':
    '2c8b714e2825c64cd444957d4007b4f9d88211974be6c1b95c3636a6986edeea',
  'tiny-ro alone mcp-abap://guide/tool/GetFunctionModuleVersions':
    'f20e422244cca37e7e61c7508d1734dd270a6f618d2ac6febf4e162fbe97568f',
  'tiny-ro alone mcp-abap://guide/tool/GetFunctionModuleVersionSource':
    'd4ee4cf1e7d407e09e3bce2b83db3e8817ef99f3bcccfa9a5a6a37560b6765e8',
  'tiny-ro alone mcp-abap://guide/tool/GetFunctionModuleVersionDiff':
    '97defb2cd1fd44b822a2f051790279723c85f5d5e445130e7511c42b64705fc0',
  'tiny-ro alone mcp-abap://guide/tool/GetTableVersions':
    '54014316564afb45258badf6fcf683d3f3337d8747bd55bcb5ac1a89555a4226',
  'tiny-ro alone mcp-abap://guide/tool/GetTableVersionSource':
    '89b756174e312efecc34d2bfa09a85d8d1dfd0cc6e73148f0ed681ae02035f23',
  'tiny-ro alone mcp-abap://guide/tool/GetTableVersionDiff':
    '9d31b57165f51a37949767bbfa57c2c13a3cddfffa4e3533ef494894401e21ad',
  'tiny-ro alone mcp-abap://guide/tool/GetStructureVersions':
    'b77a4624000552714f26dbb50d4fd87ad63cb7aa5082c6e4a6696dcf7af2476b',
  'tiny-ro alone mcp-abap://guide/tool/GetStructureVersionSource':
    'd5db9b588e92124a83182e1e5b2fab9ed8f5a16445d915e48589236af05113c0',
  'tiny-ro alone mcp-abap://guide/tool/GetStructureVersionDiff':
    '2edf488141ba97d4eb2377810b5c9e9a8bc68f912a1d619f6341a262e5f8664a',
  'tiny-ro alone mcp-abap://guide/tool/GetDdlVersions':
    '77110a47e7c32036cc745adc0a3c90999edb3bfc08e933d65f6bb341ec025e8e',
  'tiny-ro alone mcp-abap://guide/tool/GetDdlVersionSource':
    '33e0bb70c0d624ae46c33214405f1f191cee52eeeda14e1215cc7a9699e774d4',
  'tiny-ro alone mcp-abap://guide/tool/GetDdlVersionDiff':
    '43b7cecf6fac40d9382d06c41de583e3e3e884660e754a7daeff99df9f15df23',
  'tiny-ro alone mcp-abap://guide/tool/GetBehaviorDefinitionVersions':
    '9f19c992ccdb35a2af440735f3d97cd07f621b74c05cd885991bf5667c1eadbb',
  'tiny-ro alone mcp-abap://guide/tool/GetBehaviorDefinitionVersionSource':
    '04c719dba2b663cd8d0ce8fdae515ad9d16b5d02297a5a15f0f5344533a803c7',
  'tiny-ro alone mcp-abap://guide/tool/GetBehaviorDefinitionVersionDiff':
    '8c90b8ab7297cc3896b6dfba054834d21909c72164ea5aeaf5e70e9c1e2299d4',
  'tiny-ro alone mcp-abap://guide/tool/GetMetadataExtensionVersions':
    'eaa6a61033e7cc8be8e64673e17a31f7808abf2bbecf576eeed2e27bea6f0b6b',
  'tiny-ro alone mcp-abap://guide/tool/GetMetadataExtensionVersionSource':
    'bc15f7c3345f0d9b382579348dad65beaf20fcdc7e3cd10e7c8eadf098c07c2f',
  'tiny-ro alone mcp-abap://guide/tool/GetMetadataExtensionVersionDiff':
    '78832a2e640e630cfc337e6892d3657843a10204f626a9f071aa606eb27f254d',
  'tiny-ro alone mcp-abap://guide/tool/GetTypeGroupVersions':
    '00758c1c9b6b49c57e238278dcd16c099c013ac2016782c48cb32b75d19245cc',
  'tiny-ro alone mcp-abap://guide/tool/GetTypeGroupVersionSource':
    '5c6e283c90326f8da29351cbd168dd75bb469fb2d28e10fa4474fd8223b19f38',
  'tiny-ro alone mcp-abap://guide/tool/GetTypeGroupVersionDiff':
    'bcf460213550de968088af42d3e255c1e498919cc113c05aae56cae1469f78de',
  'tiny-ro alone mcp-abap://guide/tool/GetTableTypeVersions':
    '1429a9e2e14493f25b142d94ce68d29f91df0d0ab19815749620b17c9a8e91e0',
  'tiny-ro alone mcp-abap://guide/tool/MemorySnapshotList':
    '0251cb79c268da127990a606c6812de8f2cef60f2ed7e91845d91469c05bd7e1',
  'tiny-ro alone mcp-abap://guide/tool/MemorySnapshotGet':
    '84257a6a38382e3fc5f624a049e242c802dbcbe7de74ca54171f8f216396fa6c',
  'tiny-ro alone mcp-abap://guide/tool/MemorySnapshotDelta':
    'dba27dcca8f983e0bb1d8fb756caa04453aeab315bbf819d2aab719979d64305',
  'tiny-ro alone mcp-abap://guide/tool/GetServiceBindingPreviewUrl':
    '6ee04e106331c6bfe4ff69a76399db537d482e3ce8596f78f0c460e895ece81a',
  'tiny-ro alone mcp-abap://guide/tool/GetTypeInfo':
    '6a767a5d44f29b1ed77ceade5d0ec788b250e0e872d3454ea20c697c3ad7ddc2',
  'tiny-ro alone mcp-abap://guide/tool/GetTransaction':
    'ee54efad786e439d0863af00a30b1d37854524085990473875af290fc55d280a',
  'tiny-ro alone mcp-abap://guide/tool/RuntimeListProfilerTraceFiles':
    'f06bc46731fdd74318bea63995ac31569db945686e65ceb42f3fa10de1b877a4',
  'tiny-ro alone mcp-abap://guide/tool/RuntimeGetProfilerTraceData':
    '9b21bacad885bd16185a0d9586c04ac14e3e998dfa5d4fbdf5be0d3f5b4b3a81',
  'tiny-ro alone mcp-abap://guide/tool/RuntimeGetDumpById':
    '501d16a896db79e5d8771959936789e18bce571ac4a00ad9ecc09f964bd45b3b',
  'tiny-ro alone mcp-abap://guide/tool/RunATC':
    '81967feaa10a66036e3a284d3b51677a0dd769cb971a0b53f5c04d97a73427bf',
  'tiny-ro alone mcp-abap://guide/tool/GetATCRunStatus':
    'b8025ae648fb8859ed6f8f466630c99f12d18694797703a6ca6a7ebcc0c6086b',
  'tiny-ro alone mcp-abap://guide/tool/GetATCFindings':
    'dce3eb9066286ba952f7618ad9c3a086dc30beb2bf73b44e5c1abc22d0f26f0c',
  'tiny-ro alone mcp-abap://guide/tool/ListATCResults':
    'c2c10c420f2cf5af9956c858efd33960e6d29c064fb6336ef097c4c31fff6405',
  'tiny-ro alone mcp-abap://guide/tool/GetATCResult':
    '942675dcf4c632a552ac8501ccdf30dc45fa3f298b1759d0daf47e1c5836c657',
  'tiny-ro alone mcp-abap://guide/tool/RuntimeAnalyzeProfilerTrace':
    '7ff05862b4066c83605c63723edde1c970fc196db42b92f53c7ab9a1d59b9f44',
  'tiny-ro alone mcp-abap://guide/tool/RuntimeListFeeds':
    'c1114a511a039f262814ca6d992638bb377d34ee074367af650d475b7ed44270',
  'tiny-ro alone mcp-abap://guide/tool/GetAbapKeywordDocumentation':
    'f8f06e809b0074c29cceeecf247bd452381fce4acde10c00bf6052249f77d87e',
  'tiny-ro alone mcp-abap://guide/tool/RuntimeListSystemMessages':
    'a0a23920de409125be481d186326cdeedb3547ce44926b6363126a342439534f',
  'tiny-ro alone mcp-abap://guide/tool/RuntimeGetGatewayErrorLog':
    'fefc92b5bda6535b7e4aa0b95d44960da75e96c8804a0273692e22d720489086',
  'tiny-ro alone mcp-abap://guide/tool/GetWhereUsed':
    '8e6d0d35184d5db98fa1ee4c24921f1a8d8d843d9ed8037e182335ad7a892a89',
  'tiny-ro alone mcp-abap://guide/tool/GetObjectInfo':
    'b80841ab3176a376fbf1438a8ca93894e171302dbfb765226f6d360ac7ceeb72',
  'tiny-ro alone mcp-abap://guide/tool/GetInactiveObjects':
    'de0e1150995fa60bcc695dba56067f26944e0f89074179e13d137b974b03dfc1',
  'tiny-ro alone mcp-abap://guide/tool/GetAdtTypes':
    '7aa8e48599af6de13d25510ff61996e7c750772728ff69b89c736723433cfea5',
  'tiny-ro alone mcp-abap://guide/tool/GetObjectStructure':
    'd0d72582af65d8be9495ee594a62ea9ea03faafbc872189637e29b7fefcff23e',
  'tiny-ro alone mcp-abap://guide/tool/GetObjectOutline':
    '0da415097e95c5e0b5dd5b6db85697109e84a6d35098d0d2cdc8967cea6b9b8a',
  'tiny-ro alone mcp-abap://guide/tool/GetSourcePart':
    '33264477dbabe47af60812a8a5fdf4d34a5a387c63db600272830261c9a1f3f1',
  'tiny-ro alone mcp-abap://guide/tool/GetObjectNodeFromCache':
    'd25cdc3ed7c9d55d948260b1f7f62a365b4d1603f3f03a0fb92cfa4e2f594a81',
  'tiny-ro alone mcp-abap://guide/tool/DescribeByList':
    '4c165b9f0c1dc9d492353173bcd26cc8eea7c7c7c6a188825db7840d1b1f9905',
  'tiny-ro alone mcp-abap://guide/tool/GetPackageTree':
    'f31f7a085321fa057b3cf311bd59ebda35ece20e911adf9e2d9af993743dd2e3',
  'tiny-ro alone mcp-abap://guide/tool/GetTableContents':
    '0e1e2759118eb97459ee894cb64bfacabfa501c3d19739bd090963334e39f6aa',
  'tiny-ro alone mcp-abap://guide/tool/GetSqlQuery':
    '2a7f90ed183c635a522b42314ccb9da811834c20bbf152f1f4c39f8eb534059f',
  'tiny-ro alone mcp-abap://guide/tool/SearchObject':
    '71d4de518513933be41590a6da67311032acd6709fb3ee80246ccfde5133bf3e',
  'tiny-ro alone mcp-abap://guide/tool/SearchSource':
    '2516fce6fd47f26d130cf98ec86bb15500610c601cf854106f21e0b23cb2e0e2',
  'tiny-ro alone mcp-abap://guide/tool/GetObjectsList':
    'de7806c6d1eb311861685205cad4893a67603478c99672accbd552de92477514',
  'tiny-ro alone mcp-abap://guide/tool/GetObjectsByType':
    'de4f783e1bb85936eb214e907823a9e4cd5bced1cd9ada9e5819e9d2f49ea105',
  'tiny-ro alone mcp-abap://guide/tool/ListAbapGitRepos':
    'd06fae8029056ded9f95ae155b52d6b765c26772df5701d380275eff8db29c2e',
  'tiny-ro alone mcp-abap://guide/tool/CheckAbapGitExternalRepo':
    '81b0c076e0b6b6c6b23cbcf675c79c9541d044814a0e71b20eb013ee2a91f26d',
  'tiny-ro alone mcp-abap://guide/tool/GetAbapGitStaging':
    '17642d24fdac4570fcc77d3f89cfad255c0966c1c6bea95c60ce86493f320042',
  'tiny-ro alone mcp-abap://guide/tool/CheckAbapGitRepo':
    '3fa8556c0560e86ad1dc76e08a68c7c175a407918f41a683be7ab69dd7e31339',
  'tiny-ro alone mcp-abap://guide/tool/GetAbapGitFile':
    '19fafa7ac4d2db80ba8df39761b8db36b5c866361fb799068d69939d3a91ed6a',
  'tiny-http library mcp-abap://guide/index':
    '3f14a4ded54ada4033bbcfa608870a076e391d03f5c444db7d32b6c223d132bf',
  'tiny-http library mcp-abap://guide/scripts':
    '2db034aec0f92fb6e73604617580f57d1bb0da1a98952cac977b90a192a7c6ce',
  'tiny-http library mcp-abap://guide/tool-search':
    '729f79b911ec9bdb556e37d0cbd90d3d44e47df478900a68e1a6e199f29ab15e',
  'tiny-http library mcp-abap://guide/tools/class-interface':
    'cdfed8b595aed8bae85e972f107c29106d6973482111a1fdabb7dd592ab24213',
  'tiny-http library mcp-abap://guide/tools/program-include':
    '320d020a1644c4e0e0a4efefccf87c6c41dd678ce5ef22b56876874623b1c75a',
  'tiny-http library mcp-abap://guide/tools/function':
    'd311238e07d504cce59fc9a9c0bccfbe8bbfec7f39fb2b8384c404b6b49f5fda',
  'tiny-http library mcp-abap://guide/tools/cds':
    '5882b51abae25f273bd06a43059e6b07142543f1e3853ae095b990ee532ef8bb',
  'tiny-http library mcp-abap://guide/tools/ddic':
    'df2cdc1f835dd81b270e7ee25e943ba26a7811506fa796fcb7044cb2bc370419',
  'tiny-http library mcp-abap://guide/tools/rap':
    'd0c9eafa3a31dcf10612400a4502563df8b37099b13d62660c955c852b9ead72',
  'tiny-http library mcp-abap://guide/tools/package':
    '315c7ac5a5c63f316b1b8049504d2d64cb7c5f7fb07c17063da2b40001905ff5',
  'tiny-http library mcp-abap://guide/tools/transport':
    'a2e5cefb56a7953b0533a1324b0d5ec64ed86eb4b1a98487d2bfbe5b68857095',
  'tiny-http library mcp-abap://guide/tools/search':
    '8c6ad6d036dce76eb6b7f9791a8d639b2afa3046c46d41618020c9f714fd1b0d',
  'tiny-http library mcp-abap://guide/tools/debugger':
    'e7ae2d7524087684a403440f7c223cd5dbf208e1cb2dc8471bfa29dd7006801d',
  'tiny-http library mcp-abap://guide/tools/runtime-trace':
    'de1500bbeeb521fb11196504ce59cb9cce57d252ee8a46113d4fea64e914f1a6',
  'tiny-http library mcp-abap://guide/tools/scripts-resources':
    '48e2e6ef15e69cb4ecded12f79d06fdfd18ed0133985d65dda0476f2d89a2404',
  'tiny-http library mcp-abap://guide/usecase/analytics/explain-report':
    'e2628fd714f44655bc84e289fe4b46389dd01b187cc58eac9773dad333af897a',
  'tiny-http library mcp-abap://guide/usecase/analytics/change-impact':
    'f46392af38806de3ef8e940649ae0dffda9ea78ab2ab8a31e8f8f202d97d886d',
  'tiny-http library mcp-abap://guide/usecase/analytics/find-usages':
    'fcc20fa912ad79501d08f103f35720d7c2fe7cd40061efc8b7654b9f27eb1f62',
  'tiny-http library mcp-abap://guide/usecase/analytics/document-development':
    '49dfcc5cff1e2d29f019952dc607eb64ab439c40bf8101492cd31bbb969e8136',
  'tiny-http library mcp-abap://guide/usecase/development/change-activate':
    '73ca6f107b2bccc96466b4154d3b3610908e1567d1d4253cea60f1a8991e25c5',
  'tiny-http library mcp-abap://guide/usecase/development/create-rap':
    '0d4c47514627fb0a29629d2aa032bc918c5390852899927bca16cb5ed403391f',
  'tiny-http library mcp-abap://guide/usecase/development/run-class-or-fm':
    'ebe3140cb7451a0fd91d12dfdad2e7b38c58b1b933573cf4eaa4752ac5ab1a20',
  'tiny-http library mcp-abap://guide/usecase/support/debug':
    '5e25beacebea43f4e0bd8dee4553f599def5868ae5a31d931c67bffbc0f88c14',
  'tiny-http library mcp-abap://guide/usecase/support/dump-analysis':
    '5081beeef6ce98fc9c1b55c2158d74dc00b61ae76881ef782ef22a2dcb2f6bac',
  'tiny-http library mcp-abap://guide/usecase/support/trace-profile':
    'dc803e05f92a63da566a721c50070d9c0f22fea51b7a333accac1138a041a2ea',
  'tiny-http library mcp-abap://guide/workaround/helper-class':
    'd2c3a94fe9eafc14fd565dc9ce27bbca348c858953aeb5c1d7ccf37538f1f306',
  'tiny-http library mcp-abap://guide/workaround/run-sequence':
    'c0e47b5210143245315336501305d6162dd62a3c7834afb7545445a9670928d6',
  'tiny-http library mcp-abap://guide/workaround/customizing':
    '24d093cb5625f41fb51883c6ef27b7c669650b7c729cd926dfe72943a0335634',
  'tiny-http library mcp-abap://guide/workaround/logs':
    '7159a5116fbaab24de9c369a701a821bb69ca9e046d0517fcfa3681c5ad5a805',
  'tiny-http library mcp-abap://guide/workaround/texts':
    '27d2551267afb2a541353a17a8bf05ed4099e82854cf4bfbff35ce2070857161',
  'tiny-http library mcp-abap://guide/workaround/field-catalog':
    '842c635161051678c2b5e08eeca7f0d74186b6a4e0d6c25da879467c6a7e01ee',
  'tiny-http library mcp-abap://guide/workaround/transport-keys':
    'd1994be9df5b88dbccb1d13883d82ef702669cafc909fae2cedc5423c2616289',
  'tiny-http library mcp-abap://guide/workaround/version-history':
    '41f010aa8c87a15ad0342677d2610f441980682ba8c10d16787a632f98f49254',
  'tiny-http library mcp-abap://guide/workaround/class-enhancement':
    '2be1d430930a8460c461d0e427000ed6503f2968e1b36d49884bf6538c95b78b',
  'tiny-http library mcp-abap://guide/tool/GetPackageContents':
    '818acaaaae67123e891f5c0a4906d28af833e4c3fa5e6b7c183510250280d62f',
  'tiny-http library mcp-abap://guide/tool/GetInclude':
    '843c775fc49c520716e66d4a3a44a123d551873ccb101d97ddef55e5e78e7cb3',
  'tiny-http library mcp-abap://guide/tool/GetIncludesList':
    'd5f405d55256564cccd4bc08f1b75a8a4116b15ac07441ade75f455cf14ae089',
  'tiny-http library mcp-abap://guide/tool/GetMainPrograms':
    '8077563085586fc2c3cc6e36f2a0665b732dbb31b5a9b621e35e3c1d7ef646a0',
  'tiny-http library mcp-abap://guide/tool/GetTypeGroup':
    'f8fbca9e191f17df5eeaed2f921e659fd89a0ecb478cae3d42f0d4798168564d',
  'tiny-http library mcp-abap://guide/tool/GetEnhancements':
    'f47edc78d5d368d597ed077313256c1e8fb9e3134dbe58aae0adcc3e2808d8af',
  'tiny-http library mcp-abap://guide/tool/GetEnhancementSpot':
    '595d66704567dc1f42014b8846e44baf85f0036420d18d41195614d681f3c16b',
  'tiny-http library mcp-abap://guide/tool/GetEnhancementImpl':
    '6c6ed65b4ea3f8e82185788d90317242e72632c89283de20e5d79c142c61d473',
  'tiny-http library mcp-abap://guide/tool/GetTransport':
    'e5a541b10408a69b98bf4f21764c4b0f54b014e160440a398aa31ffaa0a2cb24',
  'tiny-http library mcp-abap://guide/tool/ListTransports':
    'b9ee2cf6324e8ba68c82e614e373395e8c5010410a25e14ebf137c823b0c20ef',
  'tiny-http library mcp-abap://guide/tool/ReadTransportObjects':
    '80dabdbdd2acaeca2a3d67c59f3e2083f2042a533b1be49c5dd76eac531d0cd8',
  'tiny-http library mcp-abap://guide/tool/ReadTransportActionLog':
    'a6740d825f3cf1132cd6a4c63266902cc3d187ee532a7d10d0bf757366a121a8',
  'tiny-http library mcp-abap://guide/tool/GetStructuresList':
    '6b2f5e90afc8e62195e91d42c24c63c291dea4a1af517b7e41a124b7b17907d3',
  'tiny-http library mcp-abap://guide/tool/GetObjectVersions':
    '898920ed556ef39f60cba4c02516fb7bc339a931f1aa81a2011768ca0a17d640',
  'tiny-http library mcp-abap://guide/tool/GetObjectDraft':
    '53e06491dbf34ea639ac4d2bc6388e196405956fa4c72367ce714d42713f416e',
  'tiny-http library mcp-abap://guide/tool/GetObjectVersionSource':
    'b86b25005ae6fda0e89bed09190bcde6cbf8fbcb3a73f40494e2cb45b919f7ad',
  'tiny-http library mcp-abap://guide/tool/GetObjectVersionDiff':
    'cbda13a9f5cf1cce9ed19c653671b21690cc76d1a967c9027eddbb5be2a0f3cb',
  'tiny-http library mcp-abap://guide/tool/ListFunctionGroupIncludes':
    'dc0f31c3c3975d2507a016eca4e0833da8574aa19b312e84fb0aab5fc77ac504',
  'tiny-http library mcp-abap://guide/tool/ListFunctionModules':
    '326fe104216deef260f3e4312d3bb978ad762a9c5d876feafbe0dad1995a5e2f',
  'tiny-http library mcp-abap://guide/tool/GetTableSettings':
    '1f6f9eea317c2ddc1f418e1f166f707446b1e42fa2b30cbf5671b899f47fa87a',
  'tiny-http library mcp-abap://guide/tool/GetDdicFields':
    'b8d758d02929f08d2d12c68bc134a158aa3d9aeb5c63a0ee033b9fb627ed2020',
  'tiny-http library mcp-abap://guide/tool/GetTextElements':
    'a9dc83b450195f4e04949d7857e5e8b97ce05b1f4d161a2517a279b1731af6e0',
  'tiny-http library mcp-abap://guide/tool/GetFunctionInclude':
    '55cb82c3446caa8ddf895cbfa547867ad9c415658a934e310ffaee9d288cafff',
  'tiny-http library mcp-abap://guide/tool/GetServiceBindingPreviewUrl':
    '6ee04e106331c6bfe4ff69a76399db537d482e3ce8596f78f0c460e895ece81a',
  'tiny-http library mcp-abap://guide/tool/GetTypeInfo':
    '6a767a5d44f29b1ed77ceade5d0ec788b250e0e872d3454ea20c697c3ad7ddc2',
  'tiny-http library mcp-abap://guide/tool/GetTransaction':
    'ee54efad786e439d0863af00a30b1d37854524085990473875af290fc55d280a',
  'tiny-http library mcp-abap://guide/tool/RuntimeListProfilerTraceFiles':
    'f06bc46731fdd74318bea63995ac31569db945686e65ceb42f3fa10de1b877a4',
  'tiny-http library mcp-abap://guide/tool/RuntimeGetProfilerTraceData':
    '9b21bacad885bd16185a0d9586c04ac14e3e998dfa5d4fbdf5be0d3f5b4b3a81',
  'tiny-http library mcp-abap://guide/tool/RuntimeGetDumpById':
    '501d16a896db79e5d8771959936789e18bce571ac4a00ad9ecc09f964bd45b3b',
  'tiny-http library mcp-abap://guide/tool/RunATC':
    '81967feaa10a66036e3a284d3b51677a0dd769cb971a0b53f5c04d97a73427bf',
  'tiny-http library mcp-abap://guide/tool/GetATCRunStatus':
    'b8025ae648fb8859ed6f8f466630c99f12d18694797703a6ca6a7ebcc0c6086b',
  'tiny-http library mcp-abap://guide/tool/GetATCFindings':
    'dce3eb9066286ba952f7618ad9c3a086dc30beb2bf73b44e5c1abc22d0f26f0c',
  'tiny-http library mcp-abap://guide/tool/ListATCResults':
    'c2c10c420f2cf5af9956c858efd33960e6d29c064fb6336ef097c4c31fff6405',
  'tiny-http library mcp-abap://guide/tool/GetATCResult':
    '942675dcf4c632a552ac8501ccdf30dc45fa3f298b1759d0daf47e1c5836c657',
  'tiny-http library mcp-abap://guide/tool/RuntimeAnalyzeProfilerTrace':
    '7ff05862b4066c83605c63723edde1c970fc196db42b92f53c7ab9a1d59b9f44',
  'tiny-http library mcp-abap://guide/tool/RuntimeListFeeds':
    'c1114a511a039f262814ca6d992638bb377d34ee074367af650d475b7ed44270',
  'tiny-http library mcp-abap://guide/tool/GetAbapKeywordDocumentation':
    'f8f06e809b0074c29cceeecf247bd452381fce4acde10c00bf6052249f77d87e',
  'tiny-http library mcp-abap://guide/tool/RuntimeListSystemMessages':
    'a0a23920de409125be481d186326cdeedb3547ce44926b6363126a342439534f',
  'tiny-http library mcp-abap://guide/tool/RuntimeGetGatewayErrorLog':
    'fefc92b5bda6535b7e4aa0b95d44960da75e96c8804a0273692e22d720489086',
  'tiny-http library mcp-abap://guide/tool/GetWhereUsed':
    '8e6d0d35184d5db98fa1ee4c24921f1a8d8d843d9ed8037e182335ad7a892a89',
  'tiny-http library mcp-abap://guide/tool/GetObjectInfo':
    'b80841ab3176a376fbf1438a8ca93894e171302dbfb765226f6d360ac7ceeb72',
  'tiny-http library mcp-abap://guide/tool/GetInactiveObjects':
    'de0e1150995fa60bcc695dba56067f26944e0f89074179e13d137b974b03dfc1',
  'tiny-http library mcp-abap://guide/tool/GetAdtTypes':
    '7aa8e48599af6de13d25510ff61996e7c750772728ff69b89c736723433cfea5',
  'tiny-http library mcp-abap://guide/tool/GetObjectStructure':
    'd0d72582af65d8be9495ee594a62ea9ea03faafbc872189637e29b7fefcff23e',
  'tiny-http library mcp-abap://guide/tool/GetObjectOutline':
    '0da415097e95c5e0b5dd5b6db85697109e84a6d35098d0d2cdc8967cea6b9b8a',
  'tiny-http library mcp-abap://guide/tool/GetSourcePart':
    '33264477dbabe47af60812a8a5fdf4d34a5a387c63db600272830261c9a1f3f1',
  'tiny-http library mcp-abap://guide/tool/GetObjectNodeFromCache':
    'd25cdc3ed7c9d55d948260b1f7f62a365b4d1603f3f03a0fb92cfa4e2f594a81',
  'tiny-http library mcp-abap://guide/tool/DescribeByList':
    '4c165b9f0c1dc9d492353173bcd26cc8eea7c7c7c6a188825db7840d1b1f9905',
  'tiny-http library mcp-abap://guide/tool/GetPackageTree':
    'f31f7a085321fa057b3cf311bd59ebda35ece20e911adf9e2d9af993743dd2e3',
  'tiny-http library mcp-abap://guide/tool/GetTableContents':
    '0e1e2759118eb97459ee894cb64bfacabfa501c3d19739bd090963334e39f6aa',
  'tiny-http library mcp-abap://guide/tool/GetSqlQuery':
    '2a7f90ed183c635a522b42314ccb9da811834c20bbf152f1f4c39f8eb534059f',
  'tiny-http library mcp-abap://guide/tool/RuntimeCreateProfilerTraceParameters':
    '41b46a302cf012524b285a0b635df26572837ef62a40f329bbf523851f0e5aa3',
  'tiny-http library mcp-abap://guide/tool/RuntimeRunClass':
    'abf3c44e90b129e2a084550e5091350541ce732a26c5c77729827aee9cad5d42',
  'tiny-http library mcp-abap://guide/tool/RuntimeRunProgram':
    '531ccb0a89883b2a8979fec2807612e0fc75db001a837453dd4e5cbf0cbe83f9',
  'tiny-http library mcp-abap://guide/tool/ActivateObjects':
    'ae95facd0c096f3c02f791670332a459b44d09ead99b01c4ba076d3a70d69150',
  'tiny-http library mcp-abap://guide/tool/ActivateDomain':
    'c303174474189cff222bb55a467266c5922b2a05c66c507a8c37006021190f3f',
  'tiny-http library mcp-abap://guide/tool/ActivateTableType':
    '8e56e5407728ae97cfee4830cb23c5ba3623059869cb64f7de1b0930333dbc64',
  'tiny-http library mcp-abap://guide/tool/ActivateDataElement':
    'be68cedf40c013fb9f2f2da55722e2e2141a35fd574ac695187bcfeaf12e8d8e',
  'tiny-http library mcp-abap://guide/tool/ActivateTable':
    'e6d1878f28fb9ac08369b2cf64537a5327de8b24a3385b7e53355a1a80923911',
  'tiny-http library mcp-abap://guide/tool/ActivateStructure':
    '8e97011c668c873c5b40178a04e626d978b9143ad4fccfe002167d522ce6f57b',
  'tiny-http library mcp-abap://guide/tool/ActivateDdl':
    '6efa3667c9ae470be53b62cb7f2863201b6b10fa888a9f5a409aeeaf2f57857c',
  'tiny-http library mcp-abap://guide/tool/ActivateClass':
    '98a4621f105871613b705cf881b31a6f4119a0462f51a16ab749cfe1a6c90d9a',
  'tiny-http library mcp-abap://guide/tool/ActivateInterface':
    '9647932cb83f5bfa4cfe9643e134b8808b7ed77da2d1c366baf973afe1aa31ae',
  'tiny-http library mcp-abap://guide/tool/ActivateProgram':
    'b6b482ac48606ea11a6ba2ea471608788967ea42aaedbc4b3625418bcb0d2a0a',
  'tiny-http library mcp-abap://guide/tool/ActivateInclude':
    '9aa6ba0d76808ace81021dea1956a703c080d9b818bca60268139aa40c68d826',
  'tiny-http library mcp-abap://guide/tool/ActivateTypeGroup':
    '6e22a8787d8edb2a009a0ec8f51c65c03aa9a978da2237da133c7d74da994ea5',
  'tiny-http library mcp-abap://guide/tool/ActivateFunctionModule':
    'b128941087653ae1e887f1d11da683cc64adc532680d635a231bdd0964585e4c',
  'tiny-http library mcp-abap://guide/tool/ActivateFunctionGroup':
    'adeae571bc65b2571af1fee46f643d78b476d49d6c4ec79cb4481638ceaac5e8',
  'tiny-http library mcp-abap://guide/tool/ActivateBehaviorDefinition':
    '56647ad82eaa83159e27fd475a14027b8a78f8268536ceafe40257a215f47c75',
  'tiny-http library mcp-abap://guide/tool/ActivateMetadataExtension':
    '545f5de24ff61b049c8c47c577eae67e4fd74e64ac8be3ffc24a77a02d14cfb0',
  'tiny-http library mcp-abap://guide/tool/ActivateServiceDefinition':
    '7051e1f757ce36a780cb0fd5476957ce04a85de91cdce25381cf169e7e193b4e',
  'tiny-http library mcp-abap://guide/tool/ActivateServiceBinding':
    '3a5dc23d00c53ca5ffb93d259787cd419da7348880679a9be8970d9a138410bb',
  'tiny-http library mcp-abap://guide/tool/CreatePackage':
    'ea2d2987fce33cff0234a74cc0df5ad38293d9e6b671767e8b16712aa7930742',
  'tiny-http library mcp-abap://guide/tool/UpdatePackage':
    '4e3179b67aafd160b0fdd8eca2cb3ca8c12bd667fbd5cdb940771ef462029950',
  'tiny-http library mcp-abap://guide/tool/DeletePackage':
    'c1b3251515e2788147b398b4603d5b5f2e70e8240bdd69778a1bc04e8bfe5501',
  'tiny-http library mcp-abap://guide/tool/GetPackage':
    '2d70ffc884225f5e663951dc56073d1742fd15ef53a2d0d724174ca46e79397c',
  'tiny-http library mcp-abap://guide/tool/CreateDomain':
    '1204df96e4fae6decb3166dccc2198a5c05fc9d0b98308cc4ae0b169c5bb4e84',
  'tiny-http library mcp-abap://guide/tool/GetDomain':
    'b1a8f3cf957598cde10a7572ec5195bdfaef081d5cbfb51109ee56483fcac66d',
  'tiny-http library mcp-abap://guide/tool/GetTableType':
    'f70280ae26d8952f91dc1a409d188b02bae7fad56b49a5848bb194707f6f7801',
  'tiny-http library mcp-abap://guide/tool/CreateTableType':
    'c533434ac31a8670d6b93e7ec836e9a07adb9889ce6fc8d7d02c7a8361b402e5',
  'tiny-http library mcp-abap://guide/tool/UpdateTableType':
    '4befb344cb1f6936728486ed0af0545a534d38bf6eccc3517ae8b5f9fedf2d30',
  'tiny-http library mcp-abap://guide/tool/DeleteTableType':
    '40acc33779372d4c81eb45dbecab55241745bd4e38504c62c5e1181acad6551e',
  'tiny-http library mcp-abap://guide/tool/CheckTableType':
    '203d72779d71062ad60ca8949de3a1a24dd79f8db1367630437a2fb43fcd37ca',
  'tiny-http library mcp-abap://guide/tool/UpdateDomain':
    'c3b3518c7a2367a96a5629472eac29da7e612604138c18b068cc667eef96d5c8',
  'tiny-http library mcp-abap://guide/tool/DeleteDomain':
    'f651e8a49e5eef5f65423ae8ea09db2fb00a8e881b1fce32932ccddd25554a00',
  'tiny-http library mcp-abap://guide/tool/GetMessageClass':
    'c00044f288e909630fac4c6c398f8d18df15ac415275be68c849ee46e7eb2a0e',
  'tiny-http library mcp-abap://guide/tool/CreateMessageClass':
    'b4f2dc90973bda1427ec56bec01744b1293f62dd674554ee01c87ad5e035f5b6',
  'tiny-http library mcp-abap://guide/tool/UpdateMessageClass':
    '090126daaa7f0dc7e602ca13c22525ddc04c34cc89ed63b8a7d9525936591668',
  'tiny-http library mcp-abap://guide/tool/DeleteMessageClass':
    '93f36e006343674521219e50b19ee96f34ec5dc8ece84cf5445ea2d8b859e66d',
  'tiny-http library mcp-abap://guide/tool/GetMessageClassMessage':
    'b2115a9ff5a6a8894c5874e9bb6c2ecdae9076ecd64497ca7d78076ed5579210',
  'tiny-http library mcp-abap://guide/tool/CreateMessageClassMessage':
    '3307c2e0ffbdf068f092907d4e2a8373e30327834a5f0d8ca17a58d514c7bc78',
  'tiny-http library mcp-abap://guide/tool/UpdateMessageClassMessage':
    'f13988a6b9a3d2adf40d6440505112aa03710f51933864eefd4ad554eadca8d2',
  'tiny-http library mcp-abap://guide/tool/DeleteMessageClassMessage':
    'f419496bef28efa5254dd0056ab00c3dc8260a371cf38b80c24f37068f8c2ad1',
  'tiny-http library mcp-abap://guide/tool/CreateDataElement':
    'cbb2fafe5be600b0f7188b10174e66b08fdb80ba6f1d6009208165decd06f154',
  'tiny-http library mcp-abap://guide/tool/GetDataElement':
    '71b786c44d609f2dad79f3ff5da2a0fb20dca13c245a1ae19a260c912a9b39e1',
  'tiny-http library mcp-abap://guide/tool/UpdateDataElement':
    '8a55c61489c69d0209b3efcf5924486bed9d3ba9e7be46449e19e11c00b538e7',
  'tiny-http library mcp-abap://guide/tool/DeleteDataElement':
    '93967a6f284a37b502063498e842c3b84a3edbb5835882ed43a9ab99ee56dcc1',
  'tiny-http library mcp-abap://guide/tool/CreateTransport':
    'c73618f83f60040847c3ff9f117f826ee90aa519b18b018dd68202a0fe6cbea4',
  'tiny-http library mcp-abap://guide/tool/CreateTransportTask':
    '27cbff8ab92f0da8fed1b13831ad7cb2a82c3c51332ccdf2b9838213ec58f430',
  'tiny-http library mcp-abap://guide/tool/RemoveTransportObject':
    '7f4fdc95cb930e2f3f1764d82d716fa28bed880002ae25ae7670143435acf188',
  'tiny-http library mcp-abap://guide/tool/SortAndCompressTransportTask':
    'd0317e9b2f3d1ce54f75ec73deaba7c22c9a4418b22b886997d335f4f43182c0',
  'tiny-http library mcp-abap://guide/tool/MoveTransportObjects':
    'ca29755cfaa11086a201f94272645b1dd3027e3c5ac7cae907d52d733cc5c4dd',
  'tiny-http library mcp-abap://guide/tool/AddTransportObject':
    '4b85cee3b84ab34ded6bce9ae1f3c66087e232bf77e6d549c944d773850063ca',
  'tiny-http library mcp-abap://guide/tool/CreateTable':
    '1aed12fcaa519d22d9e6c900f011eaa0c1ef3c58bd50e4526803a39e8987b391',
  'tiny-http library mcp-abap://guide/tool/GetTable':
    'fb20868fd3b3ad2ff3c3790085b9c196a42d3efc39be0e5f6cceeca877f54def',
  'tiny-http library mcp-abap://guide/tool/UpdateTable':
    'c48d2387e0d0700f6cf6a2c25a686928c490e1f0a5f4a8d75ca32a879a9645d4',
  'tiny-http library mcp-abap://guide/tool/UpdateTableSettings':
    '596ecbf411c2889eae8d3e83dbc56d531986c768dddadd46e15f74c3d58f6d54',
  'tiny-http library mcp-abap://guide/tool/UpdateTextElements':
    '0fede6d6752ab1455acb2c6c9f1ed732c70dd0ed4fd8c56e337df41c164dfc44',
  'tiny-http library mcp-abap://guide/tool/DeleteTable':
    '8f263543dd20965ee7e3438b321bfa02051021eee844176ea3158f0de8f745cd',
  'tiny-http library mcp-abap://guide/tool/CreateStructure':
    '3b25848a3f48220365a3bdf7f287abc0e99bded1584921b810651eab4c449a22',
  'tiny-http library mcp-abap://guide/tool/GetStructure':
    '0befdb0c57cd7ff45a35d248a6fb584f35a20ab539cc4c93615fbcfcc2b1a40c',
  'tiny-http library mcp-abap://guide/tool/UpdateStructure':
    '1a319cbf769e9056c922314c717f8bdda5662928c3b6e2fd7022d6e30110daf7',
  'tiny-http library mcp-abap://guide/tool/DeleteStructure':
    'e3180b56d0f9009069d8e86bf61e94050e5b022fd6c4178d6d255f82b4a825f4',
  'tiny-http library mcp-abap://guide/tool/CreateDdl':
    '03ebf454f91835233e11d7849d4ae4ba8c29934ef8b496162ebf9cafa1229d1d',
  'tiny-http library mcp-abap://guide/tool/GetDdl':
    '265850b037d4a7d6d9885d076ea5ce06944f36c4692471c9acbc889fd0d1407d',
  'tiny-http library mcp-abap://guide/tool/UpdateDdl':
    '91a056d477feba6879c151cded9309816a81ae5d1e6a1aa74e68a8248c3636d1',
  'tiny-http library mcp-abap://guide/tool/DeleteDdl':
    '2814b22c4e9cfcfb0896e1ac06199115a3e9d6b902253845e4869db0680a94ad',
  'tiny-http library mcp-abap://guide/tool/CreateServiceDefinition':
    '2e6842d5eaf6b9a7479023fd554dd60654a663296b5bb9cbd61841f9e378b10b',
  'tiny-http library mcp-abap://guide/tool/GetServiceDefinition':
    '9cb3bcab2cc42e20409aae00370504d7fda541a2e9083a76d5492096375aa859',
  'tiny-http library mcp-abap://guide/tool/UpdateServiceDefinition':
    '95da27ede4a5bf980efc40f2842329ebb0f2f63b4ea3a5667019132d5e53fa1a',
  'tiny-http library mcp-abap://guide/tool/DeleteServiceDefinition':
    '6c352eb7fe0c4bf1bed5da7363eaafdacf96de40628a9ffc4014ec035a34e25b',
  'tiny-http library mcp-abap://guide/tool/CreateServiceBinding':
    '3da74e8e80a64f9488cd8b84781cb736ec156b0eca9ba5590bb821ca22c77dcf',
  'tiny-http library mcp-abap://guide/tool/ListServiceBindingTypes':
    '7970bacfbd2ea3da076c1c536d013425447681ee0dd55a89818e5996c039c1b1',
  'tiny-http library mcp-abap://guide/tool/GetServiceBinding':
    '006975d18a499434c7e5a1aff57e88fd08531d263a49050f15b8f4562fb249a0',
  'tiny-http library mcp-abap://guide/tool/UpdateServiceBinding':
    '81fcba308d3ff9b714893edfaab45f50513e5167f85419d8a414c28176b3e2ae',
  'tiny-http library mcp-abap://guide/tool/ValidateServiceBinding':
    'b36a1775baac3eaab4950fb73216b1eb39f0c20819c36eaef04a154a9ef356be',
  'tiny-http library mcp-abap://guide/tool/DeleteServiceBinding':
    '1983ba7766f10608115327e2ffee5a9057495b0aa74b078e7ff99f7b8c7cc0ea',
  'tiny-http library mcp-abap://guide/tool/GetClass':
    '9a6235d2a1233361212100100c5076f425a1c47813f2e93a53c26f3b66f36014',
  'tiny-http library mcp-abap://guide/tool/CreateClass':
    '9389a8352acc50c6b5190beee4c6d6166b0e8d6e461df216e2ace8fadc82b6a0',
  'tiny-http library mcp-abap://guide/tool/UpdateClass':
    '113faba9dab5181d2dca44f8497f2e2fe88cd15c1c67371b2f19fb6f4b5e464d',
  'tiny-http library mcp-abap://guide/tool/DeleteClass':
    '182389067823735840f73302d4d9a38ddf8e2c05fe33aeb7019c306ca57bac31',
  'tiny-http library mcp-abap://guide/tool/CreateUnitTest':
    '7faba3cc23b4dc5fe393c7ae819861216f59d7ceee945e9693b283e29f24a166',
  'tiny-http library mcp-abap://guide/tool/RunUnitTest':
    '13747b8150935c028957b023ad2694819476a0192333ec8c2a065660a0234f48',
  'tiny-http library mcp-abap://guide/tool/GetUnitTestResult':
    '29b5139da8e17e972411d50dfd0cb056cd181e5df595098958588c74fdb76023',
  'tiny-http library mcp-abap://guide/tool/UpdateUnitTest':
    '97411aa0052abcc46f0bb61566efed9470cb82d338037de0afbb4cd286755414',
  'tiny-http library mcp-abap://guide/tool/DeleteUnitTest':
    'f888d8c40532b7a6935c73b34a3e766e6861e31a601c60298cca4aa265b9a4d8',
  'tiny-http library mcp-abap://guide/tool/CreateCdsUnitTest':
    'd3fc66b4b3fc7334fc7d2fff6de68eeea4439210f0ac8521c3f4a6945f51b150',
  'tiny-http library mcp-abap://guide/tool/UpdateCdsUnitTest':
    '2b0e73fd8d6b59ece508cee499484f5ee54476de097d909af8f317509c1208a6',
  'tiny-http library mcp-abap://guide/tool/DeleteCdsUnitTest':
    '17a71ecdfcd55d2ab87adb974b70388cba02fa66d036b7e41ec14bb32c25caba',
  'tiny-http library mcp-abap://guide/tool/RunCdsUnitTest':
    'cc0f9915b7ee2c870ff2d4facbdfaf66ddae335187c8deac7813215a77398f4e',
  'tiny-http library mcp-abap://guide/tool/CreateProgramUnitTest':
    '09eb7c26b74fa4aacb651bc31c2c85ceccc7d5a481e2dfeb80bdda109041d0da',
  'tiny-http library mcp-abap://guide/tool/UpdateProgramUnitTest':
    '231eaa848fa4354d283069dc518de0c435dba433d460629c3f18aa83a30a4d49',
  'tiny-http library mcp-abap://guide/tool/RunProgramUnitTest':
    '8f2ff09447f14692f1ccebae2e3ca9aa4357ea8fea5a4f8e915db8548dd4ebae',
  'tiny-http library mcp-abap://guide/tool/CreateFunctionGroupUnitTest':
    'd20ba5a313efec082153b8c592100707571ebc8585da2ea8f8e4cd4f2c03b7db',
  'tiny-http library mcp-abap://guide/tool/UpdateFunctionGroupUnitTest':
    '04ba49d4919cb95c2619d62adbe8d1321e223c4b4384c524a81b7175b898a03f',
  'tiny-http library mcp-abap://guide/tool/RunFunctionGroupUnitTest':
    'c206ade1cda217059af113f6c3f1c8a67e8833a1cadd44b1235b07c6c776b7c4',
  'tiny-http library mcp-abap://guide/tool/RunFunctionModuleUnitTest':
    'e0df612ec5ec5d061763ca9391493e64d2e0393e92a762e25afe7ebddacabfc9',
  'tiny-http library mcp-abap://guide/tool/RunAbapUnit':
    'c5770788c9a8d11a5b79211dc5bedc0085e1fac7636187e11d6616907f2d1962',
  'tiny-http library mcp-abap://guide/tool/GetLocalTestClass':
    '293ce03ec60e0ad48412a62ad066f8dcd3627f439f11ba8bf460e1b35f271aa5',
  'tiny-http library mcp-abap://guide/tool/UpdateLocalTestClass':
    '653ccfd913d2ff351784fc0ae154e5811c2f57f94ed199dd3f847f1fd8be5c7f',
  'tiny-http library mcp-abap://guide/tool/DeleteLocalTestClass':
    'df18f9935d4794008ec267e938695a3db6ec6f9cd0b8fe480dad5ba767b74d54',
  'tiny-http library mcp-abap://guide/tool/GetLocalTypes':
    '0a4638c0939c2ea9edb17c000b1955249b146914e77fed0a22edc55e0c597ade',
  'tiny-http library mcp-abap://guide/tool/UpdateLocalTypes':
    '73644dc0ac9f3293b0bd83cbe08bfcc916d13f57ab610470bf549886542de406',
  'tiny-http library mcp-abap://guide/tool/DeleteLocalTypes':
    '262c1ba7a7b5fcaf702db3d2accb841be6e1239521e0bb1754f6e654b595de12',
  'tiny-http library mcp-abap://guide/tool/GetLocalDefinitions':
    '5e93423ab0e3ee9690f08e8950a0a51838af0069a36b27236ee011d4b8a4513b',
  'tiny-http library mcp-abap://guide/tool/UpdateLocalDefinitions':
    'c7b90bfaf8b2b96ac64b72691977f4ddd37f7f24dab39538bc096a905571b0ac',
  'tiny-http library mcp-abap://guide/tool/DeleteLocalDefinitions':
    '06b6003094dc3d5b09fcacff3762936966d8e0df32e8a39f694c9f52bc47a1bc',
  'tiny-http library mcp-abap://guide/tool/GetLocalMacros':
    '3e819809a6a75f0e54e37801db969fc9641bf10cbf0ce350433f94f947f1ebfa',
  'tiny-http library mcp-abap://guide/tool/UpdateLocalMacros':
    '071646e681fea59f365f7de32f6b85f5120aa0f9a2f6af7041f5d6dee68a2cbc',
  'tiny-http library mcp-abap://guide/tool/DeleteLocalMacros':
    '9fb0f881071632ce3cf13fc62a8262752ffe1b71f748828588196b6fc8159e3e',
  'tiny-http library mcp-abap://guide/tool/CreateInclude':
    'b41a730e863f1290a93cd331ce7d9485692fae8a958c34aaf605fa5480e2492f',
  'tiny-http library mcp-abap://guide/tool/UpdateInclude':
    '4b4c5c7ebd89dcbc755345e4a7f16809e5655cde16e9b756477bedc588af7776',
  'tiny-http library mcp-abap://guide/tool/UpdateIncludeMetadata':
    '92d22c9ac89a07c92c633056dd2f6d2f6759cd412caa382848a52038aab39609',
  'tiny-http library mcp-abap://guide/tool/UpdateSourcePart':
    '0d5b8fc0bf0dbb475062b135a74f23b19582b858e5b5a07dfdf22771d538efe9',
  'tiny-http library mcp-abap://guide/tool/DeleteInclude':
    '2b4b93f2633c7ae562ac7c3ca742bfc012509009e1c1983f1f029314469c4db3',
  'tiny-http library mcp-abap://guide/tool/CreateTypeGroup':
    'd634f2601180ad818e928ded718e7b5b6462de0a9ffc3c9e4df1a0cb88d29518',
  'tiny-http library mcp-abap://guide/tool/UpdateTypeGroup':
    'a75c96c14928a0b61ed1642a7ee555723fecfa3db4975a86c1e95ecc40a6c44b',
  'tiny-http library mcp-abap://guide/tool/DeleteTypeGroup':
    'f0b3bbe690818f797d8cb2383437ed80cdb0c83a89c7ee8a7cc5bf1b068ff2dd',
  'tiny-http library mcp-abap://guide/tool/CreateProgram':
    'f88be422d51d0222ea1cb09593bcf9b0285913691be1404d1aa3c219325b0990',
  'tiny-http library mcp-abap://guide/tool/GetProgram':
    'b8832061b53cfa6b5c16ca9151c9383486e11752b9f1694c8551509ed611b444',
  'tiny-http library mcp-abap://guide/tool/UpdateProgram':
    'b234f9fe17dd33f10caea8b5b5144faf837f1fc2e41dc8fa692852d99f6dfda0',
  'tiny-http library mcp-abap://guide/tool/DeleteProgram':
    'ab1d3e68e9cdacf3d8e2aba96da04fa6f25b5e036acea987b5436397d7c8ac49',
  'tiny-http library mcp-abap://guide/tool/CreateInterface':
    '696a5553ccb4e41c773a42887a4f827df460557c17614181255755a7f35e208b',
  'tiny-http library mcp-abap://guide/tool/GetInterface':
    '8a0d1e1553186db41b75f97160442993e5cc523965ecf1a882439c15c9e0c3e0',
  'tiny-http library mcp-abap://guide/tool/UpdateInterface':
    '0f9dd2424ae699a1bdabf096a430fd24d86709b417d09e5d611fbab1d238a6c6',
  'tiny-http library mcp-abap://guide/tool/DeleteInterface':
    'a5fb089b39e6e97a8cbd0b80d32088a208d01951980930e75734c7fb133bb354',
  'tiny-http library mcp-abap://guide/tool/CreateFunctionGroup':
    '937ec74f55f6be36c4186e3814bc4e2051b4d3af031163b54f2278e73b662f0d',
  'tiny-http library mcp-abap://guide/tool/GetFunctionGroup':
    'd8978b3b9129bddd1a5a45a62ae0db7a6007fbdca03fc6b136b29558a64ee784',
  'tiny-http library mcp-abap://guide/tool/UpdateFunctionGroup':
    '78bbe11744a869630843361521ff06005c758fc7d23bd1092984d0cf5dfbbb32',
  'tiny-http library mcp-abap://guide/tool/DeleteFunctionGroup':
    '036baec055ca309fe36006a82bb1a1ede36c8e1dc630feed8f9f8c64ec661535',
  'tiny-http library mcp-abap://guide/tool/CreateFunctionModule':
    'a57821e18644379db45714e0ac0b68e3e0ef4f43ffe4f907a41729b976b51608',
  'tiny-http library mcp-abap://guide/tool/GetFunctionModule':
    'dca7913afb5869e1ac8f8a586cb9da92164b3e3ab963c4a9c9ba90a4fcc06177',
  'tiny-http library mcp-abap://guide/tool/UpdateFunctionModule':
    '9809344be887c8fcf289ebbb7eac55a22758f6dce479b3e0870738e7f29c2885',
  'tiny-http library mcp-abap://guide/tool/DeleteFunctionModule':
    '83501a868aa236e5197f7faa0d0d1a515cd281e3d9d5a7a49ae8fb33cf7fb93a',
  'tiny-http library mcp-abap://guide/tool/CreateFunctionInclude':
    '50a4f15ac2af66b07e7d42c0dc74fc087018419f450759ef797915246b09004a',
  'tiny-http library mcp-abap://guide/tool/UpdateFunctionInclude':
    'adabdda9abc29bd219de2f0b444ce066a15496a15437db594accfacfd137a3fa',
  'tiny-http library mcp-abap://guide/tool/DeleteFunctionInclude':
    '99026d491c1fe04d1d30e4c511ed8234e5290b18a62869a9af060d9b00186ac6',
  'tiny-http library mcp-abap://guide/tool/CreateBehaviorDefinition':
    '98a98d77746658ffe770451c0bae57fb015147de484f44944412255e21b7aebe',
  'tiny-http library mcp-abap://guide/tool/GetBehaviorDefinition':
    'cbf189c70065a28c5ba72e14b60e3e39105b2e1d7e012d20d1dcb78e6f1e74c0',
  'tiny-http library mcp-abap://guide/tool/UpdateBehaviorDefinition':
    '9f94f198f0340bb9fb75b94e3d4dbf90c904143fe4a35785346d8320835049e5',
  'tiny-http library mcp-abap://guide/tool/DeleteBehaviorDefinition':
    '26f89dc6f7693e1c3fca1f3f179ae2fe5b4ad326f49129d13d77d4896be5e615',
  'tiny-http library mcp-abap://guide/tool/CreateBehaviorImplementation':
    '3310a3698c454259a556e60ea84f1eb51bcce8c9063f9b50a0d94dd8fd62fa77',
  'tiny-http library mcp-abap://guide/tool/GetBehaviorImplementation':
    '85a9205eccda07e8bd4518ced588d020d8a03d76d4f6d980d391128002570304',
  'tiny-http library mcp-abap://guide/tool/UpdateBehaviorImplementation':
    '50de20caf377d36d9d7e6fc657c1ab9e6d9918bc6b3f080d0bde7d96d818b049',
  'tiny-http library mcp-abap://guide/tool/DeleteBehaviorImplementation':
    '191a2ca15e498c4a85d22c239d8e8f8ce1b2627d6e49d173a5ab4691b3b23c29',
  'tiny-http library mcp-abap://guide/tool/CreateMetadataExtension':
    'c72db08410f06f57c847cac6ed8fc24a6b38c811997587fc392df0d00dabb7cd',
  'tiny-http library mcp-abap://guide/tool/GetMetadataExtension':
    '96017fc9e0fd6abcd226bd4e7d8f7a4a57ade85d3345e6551e4b1f1e075a584b',
  'tiny-http library mcp-abap://guide/tool/UpdateMetadataExtension':
    'a0c1c5b8a12fe986c98bfb375c64ec0890157f550139d64c08a08d24acee746c',
  'tiny-http library mcp-abap://guide/tool/DeleteMetadataExtension':
    'd367480adbf8844cca58b1bd1695283854f456271c2b74965dfd4469baba9d29',
  'tiny-http library mcp-abap://guide/tool/CheckBehaviorDefinition':
    'd69cfefaf5db8abeacf81066a95afc67761767b8c9102cf8dccc607e1eb4d80f',
  'tiny-http library mcp-abap://guide/tool/CheckClass':
    '78e62622ea1a12783d2bd02c78168578b2b0ad92871eecec6cd615fe6770080c',
  'tiny-http library mcp-abap://guide/tool/CheckDataElement':
    'cdada196ec869e4487dc01f0a26bcf1c8927383990dcb00b275069501c146751',
  'tiny-http library mcp-abap://guide/tool/CheckDomain':
    'df3e431f23747dc8782bad0484bcd5c698a0ef56eeda754f64b301b22ee96ef7',
  'tiny-http library mcp-abap://guide/tool/CheckFunctionGroup':
    '848fb3ef13f275daad5b17d0ef54efc7bc1fda0a28518deecc0c257438967d26',
  'tiny-http library mcp-abap://guide/tool/CheckFunctionModule':
    '95dcad39f958d42f04145dfc3eec655eafaa79b891eb8bff51c460f6f5bf6d30',
  'tiny-http library mcp-abap://guide/tool/CheckInterface':
    'ff38956ca85dfc587c161e00b0e86c398fbe854290b816b1a4329d9100eadbd5',
  'tiny-http library mcp-abap://guide/tool/CheckMetadataExtension':
    'd079def726598dfb73a5629188e539800ab3dec01fe681a40dbfa509487dc5ef',
  'tiny-http library mcp-abap://guide/tool/CheckPackage':
    'fdd5740ba15bdea97beaef761aeb1203149c295bce16500b03e11f5c675ee580',
  'tiny-http library mcp-abap://guide/tool/CheckProgram':
    'df9e42d8a61bc9dab858cd59b8db935abbfd36c8fcc226f58069b7ddb22ce037',
  'tiny-http library mcp-abap://guide/tool/CheckStructure':
    '8b3b0ac695991ecff9061e4133a61fb220a3c2641a7bc1ee473fcbf72392edbf',
  'tiny-http library mcp-abap://guide/tool/CheckTable':
    'a453f243d45ef07ff0e6c4ede82b13b8657745d7c5a775cc6db224ef88064237',
  'tiny-http library mcp-abap://guide/tool/CheckDdl':
    '742317d77c4661e160b7c7dce21a2866db0b37a64a6fa38c4a321b05ff0300f4',
  'tiny-http library mcp-abap://guide/tool/GetClassVersions':
    'de34d0db2e8747fa272cbc4666633d8f05524e1573d6f08baf34ffc7b307c801',
  'tiny-http library mcp-abap://guide/tool/GetClassVersionSource':
    '2f82ba91f8e9df7467171fca91b1d36a686e018603dfa6d4c26836d5a4bad911',
  'tiny-http library mcp-abap://guide/tool/GetClassVersionDiff':
    'c6b13755bde527a0cc95555c15f8331a28e4e71a5a7a6c46b860990989a6c9da',
  'tiny-http library mcp-abap://guide/tool/GetProgramVersions':
    '0570750f76a76287ca66b4b65cda2bc9398e90e0511552a1f0e2017731210247',
  'tiny-http library mcp-abap://guide/tool/GetProgramVersionSource':
    'cbb73759cab4b625cc58ea22b08191dfd03489c94f9aae785d0a6fecc23839e5',
  'tiny-http library mcp-abap://guide/tool/GetProgramVersionDiff':
    '3827ce68b8bf69c0899bceea93de52c0f71f4e40b618411647f90b516f5b6753',
  'tiny-http library mcp-abap://guide/tool/GetInterfaceVersions':
    '736b2c3f5e085fcdf674d8d26b26870f40acc5b40375706d015a3fb26c86c90e',
  'tiny-http library mcp-abap://guide/tool/GetInterfaceVersionSource':
    '0b3020ee19ff3a1e91f13a9ff0522c3f9387c71c46d759b8649a3dd6e68a6469',
  'tiny-http library mcp-abap://guide/tool/GetInterfaceVersionDiff':
    '2c8b714e2825c64cd444957d4007b4f9d88211974be6c1b95c3636a6986edeea',
  'tiny-http library mcp-abap://guide/tool/GetFunctionModuleVersions':
    'f20e422244cca37e7e61c7508d1734dd270a6f618d2ac6febf4e162fbe97568f',
  'tiny-http library mcp-abap://guide/tool/GetFunctionModuleVersionSource':
    'd4ee4cf1e7d407e09e3bce2b83db3e8817ef99f3bcccfa9a5a6a37560b6765e8',
  'tiny-http library mcp-abap://guide/tool/GetFunctionModuleVersionDiff':
    '97defb2cd1fd44b822a2f051790279723c85f5d5e445130e7511c42b64705fc0',
  'tiny-http library mcp-abap://guide/tool/GetTableVersions':
    '54014316564afb45258badf6fcf683d3f3337d8747bd55bcb5ac1a89555a4226',
  'tiny-http library mcp-abap://guide/tool/GetTableVersionSource':
    '89b756174e312efecc34d2bfa09a85d8d1dfd0cc6e73148f0ed681ae02035f23',
  'tiny-http library mcp-abap://guide/tool/GetTableVersionDiff':
    '9d31b57165f51a37949767bbfa57c2c13a3cddfffa4e3533ef494894401e21ad',
  'tiny-http library mcp-abap://guide/tool/GetStructureVersions':
    'b77a4624000552714f26dbb50d4fd87ad63cb7aa5082c6e4a6696dcf7af2476b',
  'tiny-http library mcp-abap://guide/tool/GetStructureVersionSource':
    'd5db9b588e92124a83182e1e5b2fab9ed8f5a16445d915e48589236af05113c0',
  'tiny-http library mcp-abap://guide/tool/GetStructureVersionDiff':
    '2edf488141ba97d4eb2377810b5c9e9a8bc68f912a1d619f6341a262e5f8664a',
  'tiny-http library mcp-abap://guide/tool/GetDdlVersions':
    '77110a47e7c32036cc745adc0a3c90999edb3bfc08e933d65f6bb341ec025e8e',
  'tiny-http library mcp-abap://guide/tool/GetDdlVersionSource':
    '33e0bb70c0d624ae46c33214405f1f191cee52eeeda14e1215cc7a9699e774d4',
  'tiny-http library mcp-abap://guide/tool/GetDdlVersionDiff':
    '43b7cecf6fac40d9382d06c41de583e3e3e884660e754a7daeff99df9f15df23',
  'tiny-http library mcp-abap://guide/tool/GetBehaviorDefinitionVersions':
    '9f19c992ccdb35a2af440735f3d97cd07f621b74c05cd885991bf5667c1eadbb',
  'tiny-http library mcp-abap://guide/tool/GetBehaviorDefinitionVersionSource':
    '04c719dba2b663cd8d0ce8fdae515ad9d16b5d02297a5a15f0f5344533a803c7',
  'tiny-http library mcp-abap://guide/tool/GetBehaviorDefinitionVersionDiff':
    '8c90b8ab7297cc3896b6dfba054834d21909c72164ea5aeaf5e70e9c1e2299d4',
  'tiny-http library mcp-abap://guide/tool/GetMetadataExtensionVersions':
    'eaa6a61033e7cc8be8e64673e17a31f7808abf2bbecf576eeed2e27bea6f0b6b',
  'tiny-http library mcp-abap://guide/tool/GetMetadataExtensionVersionSource':
    'bc15f7c3345f0d9b382579348dad65beaf20fcdc7e3cd10e7c8eadf098c07c2f',
  'tiny-http library mcp-abap://guide/tool/GetMetadataExtensionVersionDiff':
    '78832a2e640e630cfc337e6892d3657843a10204f626a9f071aa606eb27f254d',
  'tiny-http library mcp-abap://guide/tool/GetTypeGroupVersions':
    '00758c1c9b6b49c57e238278dcd16c099c013ac2016782c48cb32b75d19245cc',
  'tiny-http library mcp-abap://guide/tool/GetTypeGroupVersionSource':
    '5c6e283c90326f8da29351cbd168dd75bb469fb2d28e10fa4474fd8223b19f38',
  'tiny-http library mcp-abap://guide/tool/GetTypeGroupVersionDiff':
    'bcf460213550de968088af42d3e255c1e498919cc113c05aae56cae1469f78de',
  'tiny-http library mcp-abap://guide/tool/GetTableTypeVersions':
    '1429a9e2e14493f25b142d94ce68d29f91df0d0ab19815749620b17c9a8e91e0',
  'tiny-http library mcp-abap://guide/tool/DebugStartListener':
    '75f3122b7b6055f2f9ba88d54bcae6d4126ffe6fc81de904fb6dcc2fddd2c7ed',
  'tiny-http library mcp-abap://guide/tool/DebugTakeOverListener':
    '450772003b069dbc42eb34414126f11cc7b5a15fcc8fba25312644aa4c0ac5de',
  'tiny-http library mcp-abap://guide/tool/DebugWait':
    '7b6aeef0eb289da5e3344232eab137a0d857b7490a39c4fdf93dd00fa273331b',
  'tiny-http library mcp-abap://guide/tool/DebugSetBreakpoints':
    'da227e0211bd225fa65126d07d8b06d37743ae5da2c2fc8677660cedf55b18f6',
  'tiny-http library mcp-abap://guide/tool/DebugDeleteBreakpoint':
    'c7f87853968452cc6fe24bdc8eb43da1c869e3016aefe174f871be50f531d72d',
  'tiny-http library mcp-abap://guide/tool/DebugListBreakpoints':
    'e7ac91cb098cf6dec434f91de9ac97b5135eae8e07df2d2b32cf3f1f38a4e11d',
  'tiny-http library mcp-abap://guide/tool/DebugGetStack':
    'a08956726c4c0b699921d22517987e48046efefca7065b2cf51c6d5c07938d73',
  'tiny-http library mcp-abap://guide/tool/DebugSetStackPosition':
    '7af4b1346fd55147d2a516cbb4159868f45e0182276cea531c248ffcc44388b2',
  'tiny-http library mcp-abap://guide/tool/DebugGetVariables':
    'fbfa6290d636c3f05e95d4ce7eb542b5a6cdbc1f52b73f7c69ecf41a966da1e6',
  'tiny-http library mcp-abap://guide/tool/DebugSetVariable':
    'a06b5e3f44dca23629eaa78043581d98b624125faa8e0bfeb092a1b41796d6de',
  'tiny-http library mcp-abap://guide/tool/DebugStep':
    '43b3630ec6a8b9890152e1c22caada3a04c16b5891e52dc67e2d62a98a1d2379',
  'tiny-http library mcp-abap://guide/tool/DebugStepToLine':
    '09078ffbc8a11f029e692f05d3da0bb1154679b356acd20140b57fa207df5b19',
  'tiny-http library mcp-abap://guide/tool/DebugTerminate':
    '3e96b81e45fbfa726401e8209dbe28f6540f00d67fb5f43595bad8500ee8b855',
  'tiny-http library mcp-abap://guide/tool/DebugSetSettings':
    'e55f4c63ad0610983b76c50b7ac608cdeb57abd4a9cd923d3e272d33989263d2',
  'tiny-http library mcp-abap://guide/tool/DebugCreateWatchpoint':
    '80f4e7c9f07a2801616437e0700c475dbcbca93746158e0b04972c03a56fc87d',
  'tiny-http library mcp-abap://guide/tool/DebugListWatchpoints':
    '419e0a7b96a6a7e1a31d0ffc4cd786e4236cc1758a818a5aaffc5daa6b6e0cdf',
  'tiny-http library mcp-abap://guide/tool/DebugDeleteWatchpoint':
    'ce477dc18714e9270c91417d3e69c240886c11d03fc0d2ab9e74df3e2966d5ab',
  'tiny-http library mcp-abap://guide/tool/DebugGetMemorySizes':
    '7a5ac63d955ef3ccfc0638e85c8e663b29a24838c0592ae2df38e8c04708579a',
  'tiny-http library mcp-abap://guide/tool/DebugCreateMemorySnapshot':
    '6bf3c3641c0b567ce8e52fb7c3d24a644b8082b741ddc8632b31e039843f2255',
  'tiny-http library mcp-abap://guide/tool/DebugStop':
    'ed15bb3425e9bcbbee8e788fedf7a667bb238cf73a5442a8e6adb0db67c6d9a6',
  'tiny-http library mcp-abap://guide/tool/AmdpDebugStart':
    '5d6ceb7072f4594ffc388974fce06e9498a3923b9a0dc7afd4d00a3697542bb7',
  'tiny-http library mcp-abap://guide/tool/AmdpDebugSetBreakpoints':
    'f542ebfde0b583181a7b7af50c9e3c886d2800aca0a3a9896b2d32c489678a48',
  'tiny-http library mcp-abap://guide/tool/AmdpDebugWait':
    '8ce99bc826216f1408be73003205e4d8066f8d090e7c657725a733a3d24b5a3f',
  'tiny-http library mcp-abap://guide/tool/AmdpDebugStep':
    '5f294d4733de3ed424351655404f3ef2aae78c3d7b246de237c9019b5c45df59',
  'tiny-http library mcp-abap://guide/tool/AmdpDebugGetTable':
    'e7ccb94d4071fe846c6c17e2e78bd01ac6b53d2ffc75da4a287f7529d877a4bd',
  'tiny-http library mcp-abap://guide/tool/AmdpDebugCancel':
    '62f93f728517d9491acb11cb4fde25007e3dbd622660f43ac451d9425e40fffc',
  'tiny-http library mcp-abap://guide/tool/AmdpDebugStop':
    'c916cfea9b9c6a82c1542c8cba7d5bbe537529cc15b1fca87388e702a2787aca',
  'tiny-http library mcp-abap://guide/tool/MemorySnapshotList':
    '0251cb79c268da127990a606c6812de8f2cef60f2ed7e91845d91469c05bd7e1',
  'tiny-http library mcp-abap://guide/tool/MemorySnapshotGet':
    '84257a6a38382e3fc5f624a049e242c802dbcbe7de74ca54171f8f216396fa6c',
  'tiny-http library mcp-abap://guide/tool/MemorySnapshotDelta':
    'dba27dcca8f983e0bb1d8fb756caa04453aeab315bbf819d2aab719979d64305',
  'tiny-http library mcp-abap://guide/tool/SearchObject':
    '71d4de518513933be41590a6da67311032acd6709fb3ee80246ccfde5133bf3e',
  'tiny-http library mcp-abap://guide/tool/SearchSource':
    '2516fce6fd47f26d130cf98ec86bb15500610c601cf854106f21e0b23cb2e0e2',
  'tiny-http library mcp-abap://guide/tool/GetObjectsList':
    'de7806c6d1eb311861685205cad4893a67603478c99672accbd552de92477514',
  'tiny-http library mcp-abap://guide/tool/GetObjectsByType':
    'de4f783e1bb85936eb214e907823a9e4cd5bced1cd9ada9e5819e9d2f49ea105',
  'tiny-http library mcp-abap://guide/tool/ListAbapGitRepos':
    'd06fae8029056ded9f95ae155b52d6b765c26772df5701d380275eff8db29c2e',
  'tiny-http library mcp-abap://guide/tool/CheckAbapGitExternalRepo':
    '81b0c076e0b6b6c6b23cbcf675c79c9541d044814a0e71b20eb013ee2a91f26d',
  'tiny-http library mcp-abap://guide/tool/GetAbapGitStaging':
    '17642d24fdac4570fcc77d3f89cfad255c0966c1c6bea95c60ce86493f320042',
  'tiny-http library mcp-abap://guide/tool/CheckAbapGitRepo':
    '3fa8556c0560e86ad1dc76e08a68c7c175a407918f41a683be7ab69dd7e31339',
  'tiny-http library mcp-abap://guide/tool/GetAbapGitFile':
    '19fafa7ac4d2db80ba8df39761b8db36b5c866361fb799068d69939d3a91ed6a',
  'tiny-http library mcp-abap://guide/tool/LinkAbapGitRepo':
    '759f38aee3bcef2df9028ac1d0f54bff868b3ae4d7a2925dac5cd4abb691646c',
  'tiny-http library mcp-abap://guide/tool/UnlinkAbapGitRepo':
    '2b546f2724dcc2b94ee93b34bfcba45699a5d7115dcf9c69ded0784a7a34caab',
  'tiny-http library mcp-abap://guide/tool/PullAbapGitRepo':
    'c43f831567a64fbf9108aaec7b0b205f9562c82890701c255019f9362a00f491',
  'tiny-http library mcp-abap://guide/tool/PushAbapGitRepo':
    'befba1fc38816937ad963dad3e8ae917e3346e1142af51bf291b17313eb97d7d',
  'tiny-http library mcp-abap://guide/tool/SwitchAbapGitBranch':
    '4b1bb5f23e6686c2ec64265f7760a56c1786cfa14887598d9a4164cc2a761eb4',
  'tiny-http alone mcp-abap://guide/index':
    '38454e5441d6fe9aeb8ff511f319f15f173b3f8c290f50e31d8af832194e4c20',
  'tiny-http alone mcp-abap://guide/scripts':
    'db463ddcd94745aa8a4601d64fb9b2ee717599a31c210a31ce0cd24ca86ff0c2',
  'tiny-http alone mcp-abap://guide/tool-search':
    '729f79b911ec9bdb556e37d0cbd90d3d44e47df478900a68e1a6e199f29ab15e',
  'tiny-http alone mcp-abap://guide/tools/class-interface':
    'dd4741741810e13c4ca619a757a206e6ab2e176ab69031b7832e0a01c0b2da27',
  'tiny-http alone mcp-abap://guide/tools/program-include':
    'bdcd6dda89147c36784bd997861c195c2e1ac2d6ef16c4b6a98148a902ef5afe',
  'tiny-http alone mcp-abap://guide/tools/function':
    'd311238e07d504cce59fc9a9c0bccfbe8bbfec7f39fb2b8384c404b6b49f5fda',
  'tiny-http alone mcp-abap://guide/tools/cds':
    '5882b51abae25f273bd06a43059e6b07142543f1e3853ae095b990ee532ef8bb',
  'tiny-http alone mcp-abap://guide/tools/ddic':
    'df2cdc1f835dd81b270e7ee25e943ba26a7811506fa796fcb7044cb2bc370419',
  'tiny-http alone mcp-abap://guide/tools/rap':
    'd0c9eafa3a31dcf10612400a4502563df8b37099b13d62660c955c852b9ead72',
  'tiny-http alone mcp-abap://guide/tools/package':
    '315c7ac5a5c63f316b1b8049504d2d64cb7c5f7fb07c17063da2b40001905ff5',
  'tiny-http alone mcp-abap://guide/tools/transport':
    'a2e5cefb56a7953b0533a1324b0d5ec64ed86eb4b1a98487d2bfbe5b68857095',
  'tiny-http alone mcp-abap://guide/tools/search':
    '8c6ad6d036dce76eb6b7f9791a8d639b2afa3046c46d41618020c9f714fd1b0d',
  'tiny-http alone mcp-abap://guide/tools/debugger':
    'e7ae2d7524087684a403440f7c223cd5dbf208e1cb2dc8471bfa29dd7006801d',
  'tiny-http alone mcp-abap://guide/tools/runtime-trace':
    'de1500bbeeb521fb11196504ce59cb9cce57d252ee8a46113d4fea64e914f1a6',
  'tiny-http alone mcp-abap://guide/tools/scripts-resources':
    '48e2e6ef15e69cb4ecded12f79d06fdfd18ed0133985d65dda0476f2d89a2404',
  'tiny-http alone mcp-abap://guide/usecase/analytics/explain-report':
    '7e8f76d07896549a320dfd4e0eeeaf02bd4c68ab2006a4254fc70b270549b738',
  'tiny-http alone mcp-abap://guide/usecase/analytics/change-impact':
    '68e1d1035cfe6382869799ef637aac92ef8c001a400ac8e9dbfd135609da902a',
  'tiny-http alone mcp-abap://guide/usecase/analytics/find-usages':
    '2c865ab5c040462aab823ea056c351bbab0eb06ab06f886224c9ca0be06b5263',
  'tiny-http alone mcp-abap://guide/usecase/analytics/document-development':
    '6483ff070328ed7840a1849f6b1e3a3b26a47de5a82a9ec02cd5bf26b5971c78',
  'tiny-http alone mcp-abap://guide/usecase/development/change-activate':
    '73ca6f107b2bccc96466b4154d3b3610908e1567d1d4253cea60f1a8991e25c5',
  'tiny-http alone mcp-abap://guide/usecase/development/create-rap':
    '0d4c47514627fb0a29629d2aa032bc918c5390852899927bca16cb5ed403391f',
  'tiny-http alone mcp-abap://guide/usecase/development/run-class-or-fm':
    'ebe3140cb7451a0fd91d12dfdad2e7b38c58b1b933573cf4eaa4752ac5ab1a20',
  'tiny-http alone mcp-abap://guide/usecase/support/debug':
    '5e25beacebea43f4e0bd8dee4553f599def5868ae5a31d931c67bffbc0f88c14',
  'tiny-http alone mcp-abap://guide/usecase/support/dump-analysis':
    'cd73e9b358be352d4e2e4f304ec080d5125574600edb4c73754615896c211ea4',
  'tiny-http alone mcp-abap://guide/usecase/support/trace-profile':
    'dc803e05f92a63da566a721c50070d9c0f22fea51b7a333accac1138a041a2ea',
  'tiny-http alone mcp-abap://guide/workaround/helper-class':
    '339f91a4d3e2858ca26ec38895ec5804912ec044c2c9b094157fea557c0ca4fe',
  'tiny-http alone mcp-abap://guide/workaround/run-sequence':
    'c0e47b5210143245315336501305d6162dd62a3c7834afb7545445a9670928d6',
  'tiny-http alone mcp-abap://guide/workaround/customizing':
    '24d093cb5625f41fb51883c6ef27b7c669650b7c729cd926dfe72943a0335634',
  'tiny-http alone mcp-abap://guide/workaround/logs':
    'b9928b2b1a86caa668a547705337e86d9679e70988fcac667f3b839cc09fa1cc',
  'tiny-http alone mcp-abap://guide/workaround/texts':
    '1a255565be596564cee86ea1335f9e94e996f60bcd4cab2f5b260839fdb8dbf3',
  'tiny-http alone mcp-abap://guide/workaround/field-catalog':
    'b027f941b2d64bcff690081f9dbea22339adb9cb601de165959258c0fd091a98',
  'tiny-http alone mcp-abap://guide/workaround/transport-keys':
    'a210512ead305aad37c5a359e4131c5c2f949dc6dd87c68c6b484812fa55419c',
  'tiny-http alone mcp-abap://guide/workaround/version-history':
    '2c135018c5d941ed0d9a69a43f66e8169a6ac1d24aea61856616733b9f75ac12',
  'tiny-http alone mcp-abap://guide/workaround/class-enhancement':
    '29463ee891e2c960876a3784721ec5362057121e8addc4a7b4d21ec7d282d8b1',
  'tiny-http alone mcp-abap://guide/tool/GetPackageContents':
    '818acaaaae67123e891f5c0a4906d28af833e4c3fa5e6b7c183510250280d62f',
  'tiny-http alone mcp-abap://guide/tool/GetInclude':
    '843c775fc49c520716e66d4a3a44a123d551873ccb101d97ddef55e5e78e7cb3',
  'tiny-http alone mcp-abap://guide/tool/GetIncludesList':
    'd5f405d55256564cccd4bc08f1b75a8a4116b15ac07441ade75f455cf14ae089',
  'tiny-http alone mcp-abap://guide/tool/GetMainPrograms':
    '8077563085586fc2c3cc6e36f2a0665b732dbb31b5a9b621e35e3c1d7ef646a0',
  'tiny-http alone mcp-abap://guide/tool/GetTypeGroup':
    'f8fbca9e191f17df5eeaed2f921e659fd89a0ecb478cae3d42f0d4798168564d',
  'tiny-http alone mcp-abap://guide/tool/GetEnhancements':
    'fd646e12a9ede1a54dd60609935bbcc9379ea61d81f88703632342c8c69b6ab3',
  'tiny-http alone mcp-abap://guide/tool/GetEnhancementSpot':
    '595d66704567dc1f42014b8846e44baf85f0036420d18d41195614d681f3c16b',
  'tiny-http alone mcp-abap://guide/tool/GetEnhancementImpl':
    '6c6ed65b4ea3f8e82185788d90317242e72632c89283de20e5d79c142c61d473',
  'tiny-http alone mcp-abap://guide/tool/GetTransport':
    'e5a541b10408a69b98bf4f21764c4b0f54b014e160440a398aa31ffaa0a2cb24',
  'tiny-http alone mcp-abap://guide/tool/ListTransports':
    'b9ee2cf6324e8ba68c82e614e373395e8c5010410a25e14ebf137c823b0c20ef',
  'tiny-http alone mcp-abap://guide/tool/ReadTransportObjects':
    '80dabdbdd2acaeca2a3d67c59f3e2083f2042a533b1be49c5dd76eac531d0cd8',
  'tiny-http alone mcp-abap://guide/tool/ReadTransportActionLog':
    'a6740d825f3cf1132cd6a4c63266902cc3d187ee532a7d10d0bf757366a121a8',
  'tiny-http alone mcp-abap://guide/tool/GetStructuresList':
    '6b2f5e90afc8e62195e91d42c24c63c291dea4a1af517b7e41a124b7b17907d3',
  'tiny-http alone mcp-abap://guide/tool/GetObjectVersions':
    '898920ed556ef39f60cba4c02516fb7bc339a931f1aa81a2011768ca0a17d640',
  'tiny-http alone mcp-abap://guide/tool/GetObjectDraft':
    '53e06491dbf34ea639ac4d2bc6388e196405956fa4c72367ce714d42713f416e',
  'tiny-http alone mcp-abap://guide/tool/GetObjectVersionSource':
    'b86b25005ae6fda0e89bed09190bcde6cbf8fbcb3a73f40494e2cb45b919f7ad',
  'tiny-http alone mcp-abap://guide/tool/GetObjectVersionDiff':
    'cbda13a9f5cf1cce9ed19c653671b21690cc76d1a967c9027eddbb5be2a0f3cb',
  'tiny-http alone mcp-abap://guide/tool/ListFunctionGroupIncludes':
    'dc0f31c3c3975d2507a016eca4e0833da8574aa19b312e84fb0aab5fc77ac504',
  'tiny-http alone mcp-abap://guide/tool/ListFunctionModules':
    '326fe104216deef260f3e4312d3bb978ad762a9c5d876feafbe0dad1995a5e2f',
  'tiny-http alone mcp-abap://guide/tool/GetTableSettings':
    '1f6f9eea317c2ddc1f418e1f166f707446b1e42fa2b30cbf5671b899f47fa87a',
  'tiny-http alone mcp-abap://guide/tool/GetDdicFields':
    'b8d758d02929f08d2d12c68bc134a158aa3d9aeb5c63a0ee033b9fb627ed2020',
  'tiny-http alone mcp-abap://guide/tool/GetTextElements':
    'a9dc83b450195f4e04949d7857e5e8b97ce05b1f4d161a2517a279b1731af6e0',
  'tiny-http alone mcp-abap://guide/tool/GetFunctionInclude':
    '55cb82c3446caa8ddf895cbfa547867ad9c415658a934e310ffaee9d288cafff',
  'tiny-http alone mcp-abap://guide/tool/GetServiceBindingPreviewUrl':
    '6ee04e106331c6bfe4ff69a76399db537d482e3ce8596f78f0c460e895ece81a',
  'tiny-http alone mcp-abap://guide/tool/GetTypeInfo':
    '6a767a5d44f29b1ed77ceade5d0ec788b250e0e872d3454ea20c697c3ad7ddc2',
  'tiny-http alone mcp-abap://guide/tool/GetTransaction':
    'ee54efad786e439d0863af00a30b1d37854524085990473875af290fc55d280a',
  'tiny-http alone mcp-abap://guide/tool/RuntimeListProfilerTraceFiles':
    'f06bc46731fdd74318bea63995ac31569db945686e65ceb42f3fa10de1b877a4',
  'tiny-http alone mcp-abap://guide/tool/RuntimeGetProfilerTraceData':
    '9b21bacad885bd16185a0d9586c04ac14e3e998dfa5d4fbdf5be0d3f5b4b3a81',
  'tiny-http alone mcp-abap://guide/tool/RuntimeGetDumpById':
    '501d16a896db79e5d8771959936789e18bce571ac4a00ad9ecc09f964bd45b3b',
  'tiny-http alone mcp-abap://guide/tool/RunATC':
    '81967feaa10a66036e3a284d3b51677a0dd769cb971a0b53f5c04d97a73427bf',
  'tiny-http alone mcp-abap://guide/tool/GetATCRunStatus':
    'b8025ae648fb8859ed6f8f466630c99f12d18694797703a6ca6a7ebcc0c6086b',
  'tiny-http alone mcp-abap://guide/tool/GetATCFindings':
    'dce3eb9066286ba952f7618ad9c3a086dc30beb2bf73b44e5c1abc22d0f26f0c',
  'tiny-http alone mcp-abap://guide/tool/ListATCResults':
    'c2c10c420f2cf5af9956c858efd33960e6d29c064fb6336ef097c4c31fff6405',
  'tiny-http alone mcp-abap://guide/tool/GetATCResult':
    '942675dcf4c632a552ac8501ccdf30dc45fa3f298b1759d0daf47e1c5836c657',
  'tiny-http alone mcp-abap://guide/tool/RuntimeAnalyzeProfilerTrace':
    '7ff05862b4066c83605c63723edde1c970fc196db42b92f53c7ab9a1d59b9f44',
  'tiny-http alone mcp-abap://guide/tool/RuntimeListFeeds':
    'c1114a511a039f262814ca6d992638bb377d34ee074367af650d475b7ed44270',
  'tiny-http alone mcp-abap://guide/tool/GetAbapKeywordDocumentation':
    'f8f06e809b0074c29cceeecf247bd452381fce4acde10c00bf6052249f77d87e',
  'tiny-http alone mcp-abap://guide/tool/RuntimeListSystemMessages':
    'a0a23920de409125be481d186326cdeedb3547ce44926b6363126a342439534f',
  'tiny-http alone mcp-abap://guide/tool/RuntimeGetGatewayErrorLog':
    'fefc92b5bda6535b7e4aa0b95d44960da75e96c8804a0273692e22d720489086',
  'tiny-http alone mcp-abap://guide/tool/GetWhereUsed':
    '8e6d0d35184d5db98fa1ee4c24921f1a8d8d843d9ed8037e182335ad7a892a89',
  'tiny-http alone mcp-abap://guide/tool/GetObjectInfo':
    'b80841ab3176a376fbf1438a8ca93894e171302dbfb765226f6d360ac7ceeb72',
  'tiny-http alone mcp-abap://guide/tool/GetInactiveObjects':
    'de0e1150995fa60bcc695dba56067f26944e0f89074179e13d137b974b03dfc1',
  'tiny-http alone mcp-abap://guide/tool/GetAdtTypes':
    '7aa8e48599af6de13d25510ff61996e7c750772728ff69b89c736723433cfea5',
  'tiny-http alone mcp-abap://guide/tool/GetObjectStructure':
    'd0d72582af65d8be9495ee594a62ea9ea03faafbc872189637e29b7fefcff23e',
  'tiny-http alone mcp-abap://guide/tool/GetObjectOutline':
    '0da415097e95c5e0b5dd5b6db85697109e84a6d35098d0d2cdc8967cea6b9b8a',
  'tiny-http alone mcp-abap://guide/tool/GetSourcePart':
    '33264477dbabe47af60812a8a5fdf4d34a5a387c63db600272830261c9a1f3f1',
  'tiny-http alone mcp-abap://guide/tool/GetObjectNodeFromCache':
    'd25cdc3ed7c9d55d948260b1f7f62a365b4d1603f3f03a0fb92cfa4e2f594a81',
  'tiny-http alone mcp-abap://guide/tool/DescribeByList':
    '4c165b9f0c1dc9d492353173bcd26cc8eea7c7c7c6a188825db7840d1b1f9905',
  'tiny-http alone mcp-abap://guide/tool/GetPackageTree':
    'f31f7a085321fa057b3cf311bd59ebda35ece20e911adf9e2d9af993743dd2e3',
  'tiny-http alone mcp-abap://guide/tool/GetTableContents':
    '0e1e2759118eb97459ee894cb64bfacabfa501c3d19739bd090963334e39f6aa',
  'tiny-http alone mcp-abap://guide/tool/GetSqlQuery':
    '2a7f90ed183c635a522b42314ccb9da811834c20bbf152f1f4c39f8eb534059f',
  'tiny-http alone mcp-abap://guide/tool/RuntimeCreateProfilerTraceParameters':
    '41b46a302cf012524b285a0b635df26572837ef62a40f329bbf523851f0e5aa3',
  'tiny-http alone mcp-abap://guide/tool/RuntimeRunClass':
    'abf3c44e90b129e2a084550e5091350541ce732a26c5c77729827aee9cad5d42',
  'tiny-http alone mcp-abap://guide/tool/RuntimeRunProgram':
    '531ccb0a89883b2a8979fec2807612e0fc75db001a837453dd4e5cbf0cbe83f9',
  'tiny-http alone mcp-abap://guide/tool/ActivateObjects':
    'ae95facd0c096f3c02f791670332a459b44d09ead99b01c4ba076d3a70d69150',
  'tiny-http alone mcp-abap://guide/tool/ActivateDomain':
    'c303174474189cff222bb55a467266c5922b2a05c66c507a8c37006021190f3f',
  'tiny-http alone mcp-abap://guide/tool/ActivateTableType':
    '8e56e5407728ae97cfee4830cb23c5ba3623059869cb64f7de1b0930333dbc64',
  'tiny-http alone mcp-abap://guide/tool/ActivateDataElement':
    'be68cedf40c013fb9f2f2da55722e2e2141a35fd574ac695187bcfeaf12e8d8e',
  'tiny-http alone mcp-abap://guide/tool/ActivateTable':
    'e6d1878f28fb9ac08369b2cf64537a5327de8b24a3385b7e53355a1a80923911',
  'tiny-http alone mcp-abap://guide/tool/ActivateStructure':
    '8e97011c668c873c5b40178a04e626d978b9143ad4fccfe002167d522ce6f57b',
  'tiny-http alone mcp-abap://guide/tool/ActivateDdl':
    '6efa3667c9ae470be53b62cb7f2863201b6b10fa888a9f5a409aeeaf2f57857c',
  'tiny-http alone mcp-abap://guide/tool/ActivateClass':
    '98a4621f105871613b705cf881b31a6f4119a0462f51a16ab749cfe1a6c90d9a',
  'tiny-http alone mcp-abap://guide/tool/ActivateInterface':
    '9647932cb83f5bfa4cfe9643e134b8808b7ed77da2d1c366baf973afe1aa31ae',
  'tiny-http alone mcp-abap://guide/tool/ActivateProgram':
    'b6b482ac48606ea11a6ba2ea471608788967ea42aaedbc4b3625418bcb0d2a0a',
  'tiny-http alone mcp-abap://guide/tool/ActivateInclude':
    '9aa6ba0d76808ace81021dea1956a703c080d9b818bca60268139aa40c68d826',
  'tiny-http alone mcp-abap://guide/tool/ActivateTypeGroup':
    '6e22a8787d8edb2a009a0ec8f51c65c03aa9a978da2237da133c7d74da994ea5',
  'tiny-http alone mcp-abap://guide/tool/ActivateFunctionModule':
    'b128941087653ae1e887f1d11da683cc64adc532680d635a231bdd0964585e4c',
  'tiny-http alone mcp-abap://guide/tool/ActivateFunctionGroup':
    'adeae571bc65b2571af1fee46f643d78b476d49d6c4ec79cb4481638ceaac5e8',
  'tiny-http alone mcp-abap://guide/tool/ActivateBehaviorDefinition':
    '56647ad82eaa83159e27fd475a14027b8a78f8268536ceafe40257a215f47c75',
  'tiny-http alone mcp-abap://guide/tool/ActivateMetadataExtension':
    '545f5de24ff61b049c8c47c577eae67e4fd74e64ac8be3ffc24a77a02d14cfb0',
  'tiny-http alone mcp-abap://guide/tool/ActivateServiceDefinition':
    '7051e1f757ce36a780cb0fd5476957ce04a85de91cdce25381cf169e7e193b4e',
  'tiny-http alone mcp-abap://guide/tool/ActivateServiceBinding':
    '3a5dc23d00c53ca5ffb93d259787cd419da7348880679a9be8970d9a138410bb',
  'tiny-http alone mcp-abap://guide/tool/CreatePackage':
    'ea2d2987fce33cff0234a74cc0df5ad38293d9e6b671767e8b16712aa7930742',
  'tiny-http alone mcp-abap://guide/tool/UpdatePackage':
    '4e3179b67aafd160b0fdd8eca2cb3ca8c12bd667fbd5cdb940771ef462029950',
  'tiny-http alone mcp-abap://guide/tool/DeletePackage':
    'c1b3251515e2788147b398b4603d5b5f2e70e8240bdd69778a1bc04e8bfe5501',
  'tiny-http alone mcp-abap://guide/tool/GetPackage':
    '2d70ffc884225f5e663951dc56073d1742fd15ef53a2d0d724174ca46e79397c',
  'tiny-http alone mcp-abap://guide/tool/CreateDomain':
    '1204df96e4fae6decb3166dccc2198a5c05fc9d0b98308cc4ae0b169c5bb4e84',
  'tiny-http alone mcp-abap://guide/tool/GetDomain':
    'b1a8f3cf957598cde10a7572ec5195bdfaef081d5cbfb51109ee56483fcac66d',
  'tiny-http alone mcp-abap://guide/tool/GetTableType':
    'f70280ae26d8952f91dc1a409d188b02bae7fad56b49a5848bb194707f6f7801',
  'tiny-http alone mcp-abap://guide/tool/CreateTableType':
    'c533434ac31a8670d6b93e7ec836e9a07adb9889ce6fc8d7d02c7a8361b402e5',
  'tiny-http alone mcp-abap://guide/tool/UpdateTableType':
    '4befb344cb1f6936728486ed0af0545a534d38bf6eccc3517ae8b5f9fedf2d30',
  'tiny-http alone mcp-abap://guide/tool/DeleteTableType':
    '40acc33779372d4c81eb45dbecab55241745bd4e38504c62c5e1181acad6551e',
  'tiny-http alone mcp-abap://guide/tool/CheckTableType':
    '203d72779d71062ad60ca8949de3a1a24dd79f8db1367630437a2fb43fcd37ca',
  'tiny-http alone mcp-abap://guide/tool/UpdateDomain':
    'c3b3518c7a2367a96a5629472eac29da7e612604138c18b068cc667eef96d5c8',
  'tiny-http alone mcp-abap://guide/tool/DeleteDomain':
    'f651e8a49e5eef5f65423ae8ea09db2fb00a8e881b1fce32932ccddd25554a00',
  'tiny-http alone mcp-abap://guide/tool/GetMessageClass':
    'c00044f288e909630fac4c6c398f8d18df15ac415275be68c849ee46e7eb2a0e',
  'tiny-http alone mcp-abap://guide/tool/CreateMessageClass':
    'b4f2dc90973bda1427ec56bec01744b1293f62dd674554ee01c87ad5e035f5b6',
  'tiny-http alone mcp-abap://guide/tool/UpdateMessageClass':
    '090126daaa7f0dc7e602ca13c22525ddc04c34cc89ed63b8a7d9525936591668',
  'tiny-http alone mcp-abap://guide/tool/DeleteMessageClass':
    '93f36e006343674521219e50b19ee96f34ec5dc8ece84cf5445ea2d8b859e66d',
  'tiny-http alone mcp-abap://guide/tool/GetMessageClassMessage':
    'b2115a9ff5a6a8894c5874e9bb6c2ecdae9076ecd64497ca7d78076ed5579210',
  'tiny-http alone mcp-abap://guide/tool/CreateMessageClassMessage':
    '3307c2e0ffbdf068f092907d4e2a8373e30327834a5f0d8ca17a58d514c7bc78',
  'tiny-http alone mcp-abap://guide/tool/UpdateMessageClassMessage':
    'f13988a6b9a3d2adf40d6440505112aa03710f51933864eefd4ad554eadca8d2',
  'tiny-http alone mcp-abap://guide/tool/DeleteMessageClassMessage':
    'f419496bef28efa5254dd0056ab00c3dc8260a371cf38b80c24f37068f8c2ad1',
  'tiny-http alone mcp-abap://guide/tool/CreateDataElement':
    'cbb2fafe5be600b0f7188b10174e66b08fdb80ba6f1d6009208165decd06f154',
  'tiny-http alone mcp-abap://guide/tool/GetDataElement':
    '71b786c44d609f2dad79f3ff5da2a0fb20dca13c245a1ae19a260c912a9b39e1',
  'tiny-http alone mcp-abap://guide/tool/UpdateDataElement':
    '8a55c61489c69d0209b3efcf5924486bed9d3ba9e7be46449e19e11c00b538e7',
  'tiny-http alone mcp-abap://guide/tool/DeleteDataElement':
    '93967a6f284a37b502063498e842c3b84a3edbb5835882ed43a9ab99ee56dcc1',
  'tiny-http alone mcp-abap://guide/tool/CreateTransport':
    'c73618f83f60040847c3ff9f117f826ee90aa519b18b018dd68202a0fe6cbea4',
  'tiny-http alone mcp-abap://guide/tool/CreateTransportTask':
    '27cbff8ab92f0da8fed1b13831ad7cb2a82c3c51332ccdf2b9838213ec58f430',
  'tiny-http alone mcp-abap://guide/tool/RemoveTransportObject':
    '7f4fdc95cb930e2f3f1764d82d716fa28bed880002ae25ae7670143435acf188',
  'tiny-http alone mcp-abap://guide/tool/SortAndCompressTransportTask':
    'd0317e9b2f3d1ce54f75ec73deaba7c22c9a4418b22b886997d335f4f43182c0',
  'tiny-http alone mcp-abap://guide/tool/MoveTransportObjects':
    'ca29755cfaa11086a201f94272645b1dd3027e3c5ac7cae907d52d733cc5c4dd',
  'tiny-http alone mcp-abap://guide/tool/AddTransportObject':
    '4b85cee3b84ab34ded6bce9ae1f3c66087e232bf77e6d549c944d773850063ca',
  'tiny-http alone mcp-abap://guide/tool/CreateTable':
    '1aed12fcaa519d22d9e6c900f011eaa0c1ef3c58bd50e4526803a39e8987b391',
  'tiny-http alone mcp-abap://guide/tool/GetTable':
    'fb20868fd3b3ad2ff3c3790085b9c196a42d3efc39be0e5f6cceeca877f54def',
  'tiny-http alone mcp-abap://guide/tool/UpdateTable':
    'c48d2387e0d0700f6cf6a2c25a686928c490e1f0a5f4a8d75ca32a879a9645d4',
  'tiny-http alone mcp-abap://guide/tool/UpdateTableSettings':
    '596ecbf411c2889eae8d3e83dbc56d531986c768dddadd46e15f74c3d58f6d54',
  'tiny-http alone mcp-abap://guide/tool/UpdateTextElements':
    '0fede6d6752ab1455acb2c6c9f1ed732c70dd0ed4fd8c56e337df41c164dfc44',
  'tiny-http alone mcp-abap://guide/tool/DeleteTable':
    '8f263543dd20965ee7e3438b321bfa02051021eee844176ea3158f0de8f745cd',
  'tiny-http alone mcp-abap://guide/tool/CreateStructure':
    '3b25848a3f48220365a3bdf7f287abc0e99bded1584921b810651eab4c449a22',
  'tiny-http alone mcp-abap://guide/tool/GetStructure':
    '0befdb0c57cd7ff45a35d248a6fb584f35a20ab539cc4c93615fbcfcc2b1a40c',
  'tiny-http alone mcp-abap://guide/tool/UpdateStructure':
    '1a319cbf769e9056c922314c717f8bdda5662928c3b6e2fd7022d6e30110daf7',
  'tiny-http alone mcp-abap://guide/tool/DeleteStructure':
    'e3180b56d0f9009069d8e86bf61e94050e5b022fd6c4178d6d255f82b4a825f4',
  'tiny-http alone mcp-abap://guide/tool/CreateDdl':
    '03ebf454f91835233e11d7849d4ae4ba8c29934ef8b496162ebf9cafa1229d1d',
  'tiny-http alone mcp-abap://guide/tool/GetDdl':
    '265850b037d4a7d6d9885d076ea5ce06944f36c4692471c9acbc889fd0d1407d',
  'tiny-http alone mcp-abap://guide/tool/UpdateDdl':
    '91a056d477feba6879c151cded9309816a81ae5d1e6a1aa74e68a8248c3636d1',
  'tiny-http alone mcp-abap://guide/tool/DeleteDdl':
    '2814b22c4e9cfcfb0896e1ac06199115a3e9d6b902253845e4869db0680a94ad',
  'tiny-http alone mcp-abap://guide/tool/CreateServiceDefinition':
    '2e6842d5eaf6b9a7479023fd554dd60654a663296b5bb9cbd61841f9e378b10b',
  'tiny-http alone mcp-abap://guide/tool/GetServiceDefinition':
    '9cb3bcab2cc42e20409aae00370504d7fda541a2e9083a76d5492096375aa859',
  'tiny-http alone mcp-abap://guide/tool/UpdateServiceDefinition':
    '95da27ede4a5bf980efc40f2842329ebb0f2f63b4ea3a5667019132d5e53fa1a',
  'tiny-http alone mcp-abap://guide/tool/DeleteServiceDefinition':
    '6c352eb7fe0c4bf1bed5da7363eaafdacf96de40628a9ffc4014ec035a34e25b',
  'tiny-http alone mcp-abap://guide/tool/CreateServiceBinding':
    '3da74e8e80a64f9488cd8b84781cb736ec156b0eca9ba5590bb821ca22c77dcf',
  'tiny-http alone mcp-abap://guide/tool/ListServiceBindingTypes':
    '7970bacfbd2ea3da076c1c536d013425447681ee0dd55a89818e5996c039c1b1',
  'tiny-http alone mcp-abap://guide/tool/GetServiceBinding':
    '006975d18a499434c7e5a1aff57e88fd08531d263a49050f15b8f4562fb249a0',
  'tiny-http alone mcp-abap://guide/tool/UpdateServiceBinding':
    '81fcba308d3ff9b714893edfaab45f50513e5167f85419d8a414c28176b3e2ae',
  'tiny-http alone mcp-abap://guide/tool/ValidateServiceBinding':
    'b36a1775baac3eaab4950fb73216b1eb39f0c20819c36eaef04a154a9ef356be',
  'tiny-http alone mcp-abap://guide/tool/DeleteServiceBinding':
    '1983ba7766f10608115327e2ffee5a9057495b0aa74b078e7ff99f7b8c7cc0ea',
  'tiny-http alone mcp-abap://guide/tool/GetClass':
    '9a6235d2a1233361212100100c5076f425a1c47813f2e93a53c26f3b66f36014',
  'tiny-http alone mcp-abap://guide/tool/CreateClass':
    '9389a8352acc50c6b5190beee4c6d6166b0e8d6e461df216e2ace8fadc82b6a0',
  'tiny-http alone mcp-abap://guide/tool/UpdateClass':
    '113faba9dab5181d2dca44f8497f2e2fe88cd15c1c67371b2f19fb6f4b5e464d',
  'tiny-http alone mcp-abap://guide/tool/DeleteClass':
    '182389067823735840f73302d4d9a38ddf8e2c05fe33aeb7019c306ca57bac31',
  'tiny-http alone mcp-abap://guide/tool/CreateUnitTest':
    '7faba3cc23b4dc5fe393c7ae819861216f59d7ceee945e9693b283e29f24a166',
  'tiny-http alone mcp-abap://guide/tool/RunUnitTest':
    '13747b8150935c028957b023ad2694819476a0192333ec8c2a065660a0234f48',
  'tiny-http alone mcp-abap://guide/tool/GetUnitTestResult':
    '29b5139da8e17e972411d50dfd0cb056cd181e5df595098958588c74fdb76023',
  'tiny-http alone mcp-abap://guide/tool/UpdateUnitTest':
    '97411aa0052abcc46f0bb61566efed9470cb82d338037de0afbb4cd286755414',
  'tiny-http alone mcp-abap://guide/tool/DeleteUnitTest':
    'f888d8c40532b7a6935c73b34a3e766e6861e31a601c60298cca4aa265b9a4d8',
  'tiny-http alone mcp-abap://guide/tool/CreateCdsUnitTest':
    'd3fc66b4b3fc7334fc7d2fff6de68eeea4439210f0ac8521c3f4a6945f51b150',
  'tiny-http alone mcp-abap://guide/tool/UpdateCdsUnitTest':
    '2b0e73fd8d6b59ece508cee499484f5ee54476de097d909af8f317509c1208a6',
  'tiny-http alone mcp-abap://guide/tool/DeleteCdsUnitTest':
    '17a71ecdfcd55d2ab87adb974b70388cba02fa66d036b7e41ec14bb32c25caba',
  'tiny-http alone mcp-abap://guide/tool/RunCdsUnitTest':
    'cc0f9915b7ee2c870ff2d4facbdfaf66ddae335187c8deac7813215a77398f4e',
  'tiny-http alone mcp-abap://guide/tool/CreateProgramUnitTest':
    '09eb7c26b74fa4aacb651bc31c2c85ceccc7d5a481e2dfeb80bdda109041d0da',
  'tiny-http alone mcp-abap://guide/tool/UpdateProgramUnitTest':
    '231eaa848fa4354d283069dc518de0c435dba433d460629c3f18aa83a30a4d49',
  'tiny-http alone mcp-abap://guide/tool/RunProgramUnitTest':
    '8f2ff09447f14692f1ccebae2e3ca9aa4357ea8fea5a4f8e915db8548dd4ebae',
  'tiny-http alone mcp-abap://guide/tool/CreateFunctionGroupUnitTest':
    'd20ba5a313efec082153b8c592100707571ebc8585da2ea8f8e4cd4f2c03b7db',
  'tiny-http alone mcp-abap://guide/tool/UpdateFunctionGroupUnitTest':
    '04ba49d4919cb95c2619d62adbe8d1321e223c4b4384c524a81b7175b898a03f',
  'tiny-http alone mcp-abap://guide/tool/RunFunctionGroupUnitTest':
    'c206ade1cda217059af113f6c3f1c8a67e8833a1cadd44b1235b07c6c776b7c4',
  'tiny-http alone mcp-abap://guide/tool/RunFunctionModuleUnitTest':
    'e0df612ec5ec5d061763ca9391493e64d2e0393e92a762e25afe7ebddacabfc9',
  'tiny-http alone mcp-abap://guide/tool/RunAbapUnit':
    'c5770788c9a8d11a5b79211dc5bedc0085e1fac7636187e11d6616907f2d1962',
  'tiny-http alone mcp-abap://guide/tool/GetLocalTestClass':
    '293ce03ec60e0ad48412a62ad066f8dcd3627f439f11ba8bf460e1b35f271aa5',
  'tiny-http alone mcp-abap://guide/tool/UpdateLocalTestClass':
    '653ccfd913d2ff351784fc0ae154e5811c2f57f94ed199dd3f847f1fd8be5c7f',
  'tiny-http alone mcp-abap://guide/tool/DeleteLocalTestClass':
    'df18f9935d4794008ec267e938695a3db6ec6f9cd0b8fe480dad5ba767b74d54',
  'tiny-http alone mcp-abap://guide/tool/GetLocalTypes':
    '0a4638c0939c2ea9edb17c000b1955249b146914e77fed0a22edc55e0c597ade',
  'tiny-http alone mcp-abap://guide/tool/UpdateLocalTypes':
    '73644dc0ac9f3293b0bd83cbe08bfcc916d13f57ab610470bf549886542de406',
  'tiny-http alone mcp-abap://guide/tool/DeleteLocalTypes':
    '262c1ba7a7b5fcaf702db3d2accb841be6e1239521e0bb1754f6e654b595de12',
  'tiny-http alone mcp-abap://guide/tool/GetLocalDefinitions':
    '5e93423ab0e3ee9690f08e8950a0a51838af0069a36b27236ee011d4b8a4513b',
  'tiny-http alone mcp-abap://guide/tool/UpdateLocalDefinitions':
    'c7b90bfaf8b2b96ac64b72691977f4ddd37f7f24dab39538bc096a905571b0ac',
  'tiny-http alone mcp-abap://guide/tool/DeleteLocalDefinitions':
    '06b6003094dc3d5b09fcacff3762936966d8e0df32e8a39f694c9f52bc47a1bc',
  'tiny-http alone mcp-abap://guide/tool/GetLocalMacros':
    '3e819809a6a75f0e54e37801db969fc9641bf10cbf0ce350433f94f947f1ebfa',
  'tiny-http alone mcp-abap://guide/tool/UpdateLocalMacros':
    '071646e681fea59f365f7de32f6b85f5120aa0f9a2f6af7041f5d6dee68a2cbc',
  'tiny-http alone mcp-abap://guide/tool/DeleteLocalMacros':
    '9fb0f881071632ce3cf13fc62a8262752ffe1b71f748828588196b6fc8159e3e',
  'tiny-http alone mcp-abap://guide/tool/CreateInclude':
    'b41a730e863f1290a93cd331ce7d9485692fae8a958c34aaf605fa5480e2492f',
  'tiny-http alone mcp-abap://guide/tool/UpdateInclude':
    '4b4c5c7ebd89dcbc755345e4a7f16809e5655cde16e9b756477bedc588af7776',
  'tiny-http alone mcp-abap://guide/tool/UpdateIncludeMetadata':
    '92d22c9ac89a07c92c633056dd2f6d2f6759cd412caa382848a52038aab39609',
  'tiny-http alone mcp-abap://guide/tool/UpdateSourcePart':
    '0d5b8fc0bf0dbb475062b135a74f23b19582b858e5b5a07dfdf22771d538efe9',
  'tiny-http alone mcp-abap://guide/tool/DeleteInclude':
    '2b4b93f2633c7ae562ac7c3ca742bfc012509009e1c1983f1f029314469c4db3',
  'tiny-http alone mcp-abap://guide/tool/CreateTypeGroup':
    'd634f2601180ad818e928ded718e7b5b6462de0a9ffc3c9e4df1a0cb88d29518',
  'tiny-http alone mcp-abap://guide/tool/UpdateTypeGroup':
    'a75c96c14928a0b61ed1642a7ee555723fecfa3db4975a86c1e95ecc40a6c44b',
  'tiny-http alone mcp-abap://guide/tool/DeleteTypeGroup':
    'f0b3bbe690818f797d8cb2383437ed80cdb0c83a89c7ee8a7cc5bf1b068ff2dd',
  'tiny-http alone mcp-abap://guide/tool/CreateProgram':
    'f88be422d51d0222ea1cb09593bcf9b0285913691be1404d1aa3c219325b0990',
  'tiny-http alone mcp-abap://guide/tool/GetProgram':
    'b8832061b53cfa6b5c16ca9151c9383486e11752b9f1694c8551509ed611b444',
  'tiny-http alone mcp-abap://guide/tool/UpdateProgram':
    'b234f9fe17dd33f10caea8b5b5144faf837f1fc2e41dc8fa692852d99f6dfda0',
  'tiny-http alone mcp-abap://guide/tool/DeleteProgram':
    'ab1d3e68e9cdacf3d8e2aba96da04fa6f25b5e036acea987b5436397d7c8ac49',
  'tiny-http alone mcp-abap://guide/tool/CreateInterface':
    '696a5553ccb4e41c773a42887a4f827df460557c17614181255755a7f35e208b',
  'tiny-http alone mcp-abap://guide/tool/GetInterface':
    '8a0d1e1553186db41b75f97160442993e5cc523965ecf1a882439c15c9e0c3e0',
  'tiny-http alone mcp-abap://guide/tool/UpdateInterface':
    '0f9dd2424ae699a1bdabf096a430fd24d86709b417d09e5d611fbab1d238a6c6',
  'tiny-http alone mcp-abap://guide/tool/DeleteInterface':
    'a5fb089b39e6e97a8cbd0b80d32088a208d01951980930e75734c7fb133bb354',
  'tiny-http alone mcp-abap://guide/tool/CreateFunctionGroup':
    '937ec74f55f6be36c4186e3814bc4e2051b4d3af031163b54f2278e73b662f0d',
  'tiny-http alone mcp-abap://guide/tool/GetFunctionGroup':
    'd8978b3b9129bddd1a5a45a62ae0db7a6007fbdca03fc6b136b29558a64ee784',
  'tiny-http alone mcp-abap://guide/tool/UpdateFunctionGroup':
    '78bbe11744a869630843361521ff06005c758fc7d23bd1092984d0cf5dfbbb32',
  'tiny-http alone mcp-abap://guide/tool/DeleteFunctionGroup':
    '036baec055ca309fe36006a82bb1a1ede36c8e1dc630feed8f9f8c64ec661535',
  'tiny-http alone mcp-abap://guide/tool/CreateFunctionModule':
    'a57821e18644379db45714e0ac0b68e3e0ef4f43ffe4f907a41729b976b51608',
  'tiny-http alone mcp-abap://guide/tool/GetFunctionModule':
    'dca7913afb5869e1ac8f8a586cb9da92164b3e3ab963c4a9c9ba90a4fcc06177',
  'tiny-http alone mcp-abap://guide/tool/UpdateFunctionModule':
    '9809344be887c8fcf289ebbb7eac55a22758f6dce479b3e0870738e7f29c2885',
  'tiny-http alone mcp-abap://guide/tool/DeleteFunctionModule':
    '83501a868aa236e5197f7faa0d0d1a515cd281e3d9d5a7a49ae8fb33cf7fb93a',
  'tiny-http alone mcp-abap://guide/tool/CreateFunctionInclude':
    '50a4f15ac2af66b07e7d42c0dc74fc087018419f450759ef797915246b09004a',
  'tiny-http alone mcp-abap://guide/tool/UpdateFunctionInclude':
    'adabdda9abc29bd219de2f0b444ce066a15496a15437db594accfacfd137a3fa',
  'tiny-http alone mcp-abap://guide/tool/DeleteFunctionInclude':
    '99026d491c1fe04d1d30e4c511ed8234e5290b18a62869a9af060d9b00186ac6',
  'tiny-http alone mcp-abap://guide/tool/CreateBehaviorDefinition':
    '98a98d77746658ffe770451c0bae57fb015147de484f44944412255e21b7aebe',
  'tiny-http alone mcp-abap://guide/tool/GetBehaviorDefinition':
    'cbf189c70065a28c5ba72e14b60e3e39105b2e1d7e012d20d1dcb78e6f1e74c0',
  'tiny-http alone mcp-abap://guide/tool/UpdateBehaviorDefinition':
    '9f94f198f0340bb9fb75b94e3d4dbf90c904143fe4a35785346d8320835049e5',
  'tiny-http alone mcp-abap://guide/tool/DeleteBehaviorDefinition':
    '26f89dc6f7693e1c3fca1f3f179ae2fe5b4ad326f49129d13d77d4896be5e615',
  'tiny-http alone mcp-abap://guide/tool/CreateBehaviorImplementation':
    '3310a3698c454259a556e60ea84f1eb51bcce8c9063f9b50a0d94dd8fd62fa77',
  'tiny-http alone mcp-abap://guide/tool/GetBehaviorImplementation':
    '85a9205eccda07e8bd4518ced588d020d8a03d76d4f6d980d391128002570304',
  'tiny-http alone mcp-abap://guide/tool/UpdateBehaviorImplementation':
    '50de20caf377d36d9d7e6fc657c1ab9e6d9918bc6b3f080d0bde7d96d818b049',
  'tiny-http alone mcp-abap://guide/tool/DeleteBehaviorImplementation':
    '191a2ca15e498c4a85d22c239d8e8f8ce1b2627d6e49d173a5ab4691b3b23c29',
  'tiny-http alone mcp-abap://guide/tool/CreateMetadataExtension':
    'c72db08410f06f57c847cac6ed8fc24a6b38c811997587fc392df0d00dabb7cd',
  'tiny-http alone mcp-abap://guide/tool/GetMetadataExtension':
    '96017fc9e0fd6abcd226bd4e7d8f7a4a57ade85d3345e6551e4b1f1e075a584b',
  'tiny-http alone mcp-abap://guide/tool/UpdateMetadataExtension':
    'a0c1c5b8a12fe986c98bfb375c64ec0890157f550139d64c08a08d24acee746c',
  'tiny-http alone mcp-abap://guide/tool/DeleteMetadataExtension':
    'd367480adbf8844cca58b1bd1695283854f456271c2b74965dfd4469baba9d29',
  'tiny-http alone mcp-abap://guide/tool/CheckBehaviorDefinition':
    'd69cfefaf5db8abeacf81066a95afc67761767b8c9102cf8dccc607e1eb4d80f',
  'tiny-http alone mcp-abap://guide/tool/CheckClass':
    '78e62622ea1a12783d2bd02c78168578b2b0ad92871eecec6cd615fe6770080c',
  'tiny-http alone mcp-abap://guide/tool/CheckDataElement':
    'cdada196ec869e4487dc01f0a26bcf1c8927383990dcb00b275069501c146751',
  'tiny-http alone mcp-abap://guide/tool/CheckDomain':
    'df3e431f23747dc8782bad0484bcd5c698a0ef56eeda754f64b301b22ee96ef7',
  'tiny-http alone mcp-abap://guide/tool/CheckFunctionGroup':
    '848fb3ef13f275daad5b17d0ef54efc7bc1fda0a28518deecc0c257438967d26',
  'tiny-http alone mcp-abap://guide/tool/CheckFunctionModule':
    '95dcad39f958d42f04145dfc3eec655eafaa79b891eb8bff51c460f6f5bf6d30',
  'tiny-http alone mcp-abap://guide/tool/CheckInterface':
    'ff38956ca85dfc587c161e00b0e86c398fbe854290b816b1a4329d9100eadbd5',
  'tiny-http alone mcp-abap://guide/tool/CheckMetadataExtension':
    'd079def726598dfb73a5629188e539800ab3dec01fe681a40dbfa509487dc5ef',
  'tiny-http alone mcp-abap://guide/tool/CheckPackage':
    'fdd5740ba15bdea97beaef761aeb1203149c295bce16500b03e11f5c675ee580',
  'tiny-http alone mcp-abap://guide/tool/CheckProgram':
    'df9e42d8a61bc9dab858cd59b8db935abbfd36c8fcc226f58069b7ddb22ce037',
  'tiny-http alone mcp-abap://guide/tool/CheckStructure':
    '8b3b0ac695991ecff9061e4133a61fb220a3c2641a7bc1ee473fcbf72392edbf',
  'tiny-http alone mcp-abap://guide/tool/CheckTable':
    'a453f243d45ef07ff0e6c4ede82b13b8657745d7c5a775cc6db224ef88064237',
  'tiny-http alone mcp-abap://guide/tool/CheckDdl':
    '742317d77c4661e160b7c7dce21a2866db0b37a64a6fa38c4a321b05ff0300f4',
  'tiny-http alone mcp-abap://guide/tool/GetClassVersions':
    'de34d0db2e8747fa272cbc4666633d8f05524e1573d6f08baf34ffc7b307c801',
  'tiny-http alone mcp-abap://guide/tool/GetClassVersionSource':
    '2f82ba91f8e9df7467171fca91b1d36a686e018603dfa6d4c26836d5a4bad911',
  'tiny-http alone mcp-abap://guide/tool/GetClassVersionDiff':
    'c6b13755bde527a0cc95555c15f8331a28e4e71a5a7a6c46b860990989a6c9da',
  'tiny-http alone mcp-abap://guide/tool/GetProgramVersions':
    '0570750f76a76287ca66b4b65cda2bc9398e90e0511552a1f0e2017731210247',
  'tiny-http alone mcp-abap://guide/tool/GetProgramVersionSource':
    'cbb73759cab4b625cc58ea22b08191dfd03489c94f9aae785d0a6fecc23839e5',
  'tiny-http alone mcp-abap://guide/tool/GetProgramVersionDiff':
    '3827ce68b8bf69c0899bceea93de52c0f71f4e40b618411647f90b516f5b6753',
  'tiny-http alone mcp-abap://guide/tool/GetInterfaceVersions':
    '736b2c3f5e085fcdf674d8d26b26870f40acc5b40375706d015a3fb26c86c90e',
  'tiny-http alone mcp-abap://guide/tool/GetInterfaceVersionSource':
    '0b3020ee19ff3a1e91f13a9ff0522c3f9387c71c46d759b8649a3dd6e68a6469',
  'tiny-http alone mcp-abap://guide/tool/GetInterfaceVersionDiff':
    '2c8b714e2825c64cd444957d4007b4f9d88211974be6c1b95c3636a6986edeea',
  'tiny-http alone mcp-abap://guide/tool/GetFunctionModuleVersions':
    'f20e422244cca37e7e61c7508d1734dd270a6f618d2ac6febf4e162fbe97568f',
  'tiny-http alone mcp-abap://guide/tool/GetFunctionModuleVersionSource':
    'd4ee4cf1e7d407e09e3bce2b83db3e8817ef99f3bcccfa9a5a6a37560b6765e8',
  'tiny-http alone mcp-abap://guide/tool/GetFunctionModuleVersionDiff':
    '97defb2cd1fd44b822a2f051790279723c85f5d5e445130e7511c42b64705fc0',
  'tiny-http alone mcp-abap://guide/tool/GetTableVersions':
    '54014316564afb45258badf6fcf683d3f3337d8747bd55bcb5ac1a89555a4226',
  'tiny-http alone mcp-abap://guide/tool/GetTableVersionSource':
    '89b756174e312efecc34d2bfa09a85d8d1dfd0cc6e73148f0ed681ae02035f23',
  'tiny-http alone mcp-abap://guide/tool/GetTableVersionDiff':
    '9d31b57165f51a37949767bbfa57c2c13a3cddfffa4e3533ef494894401e21ad',
  'tiny-http alone mcp-abap://guide/tool/GetStructureVersions':
    'b77a4624000552714f26dbb50d4fd87ad63cb7aa5082c6e4a6696dcf7af2476b',
  'tiny-http alone mcp-abap://guide/tool/GetStructureVersionSource':
    'd5db9b588e92124a83182e1e5b2fab9ed8f5a16445d915e48589236af05113c0',
  'tiny-http alone mcp-abap://guide/tool/GetStructureVersionDiff':
    '2edf488141ba97d4eb2377810b5c9e9a8bc68f912a1d619f6341a262e5f8664a',
  'tiny-http alone mcp-abap://guide/tool/GetDdlVersions':
    '77110a47e7c32036cc745adc0a3c90999edb3bfc08e933d65f6bb341ec025e8e',
  'tiny-http alone mcp-abap://guide/tool/GetDdlVersionSource':
    '33e0bb70c0d624ae46c33214405f1f191cee52eeeda14e1215cc7a9699e774d4',
  'tiny-http alone mcp-abap://guide/tool/GetDdlVersionDiff':
    '43b7cecf6fac40d9382d06c41de583e3e3e884660e754a7daeff99df9f15df23',
  'tiny-http alone mcp-abap://guide/tool/GetBehaviorDefinitionVersions':
    '9f19c992ccdb35a2af440735f3d97cd07f621b74c05cd885991bf5667c1eadbb',
  'tiny-http alone mcp-abap://guide/tool/GetBehaviorDefinitionVersionSource':
    '04c719dba2b663cd8d0ce8fdae515ad9d16b5d02297a5a15f0f5344533a803c7',
  'tiny-http alone mcp-abap://guide/tool/GetBehaviorDefinitionVersionDiff':
    '8c90b8ab7297cc3896b6dfba054834d21909c72164ea5aeaf5e70e9c1e2299d4',
  'tiny-http alone mcp-abap://guide/tool/GetMetadataExtensionVersions':
    'eaa6a61033e7cc8be8e64673e17a31f7808abf2bbecf576eeed2e27bea6f0b6b',
  'tiny-http alone mcp-abap://guide/tool/GetMetadataExtensionVersionSource':
    'bc15f7c3345f0d9b382579348dad65beaf20fcdc7e3cd10e7c8eadf098c07c2f',
  'tiny-http alone mcp-abap://guide/tool/GetMetadataExtensionVersionDiff':
    '78832a2e640e630cfc337e6892d3657843a10204f626a9f071aa606eb27f254d',
  'tiny-http alone mcp-abap://guide/tool/GetTypeGroupVersions':
    '00758c1c9b6b49c57e238278dcd16c099c013ac2016782c48cb32b75d19245cc',
  'tiny-http alone mcp-abap://guide/tool/GetTypeGroupVersionSource':
    '5c6e283c90326f8da29351cbd168dd75bb469fb2d28e10fa4474fd8223b19f38',
  'tiny-http alone mcp-abap://guide/tool/GetTypeGroupVersionDiff':
    'bcf460213550de968088af42d3e255c1e498919cc113c05aae56cae1469f78de',
  'tiny-http alone mcp-abap://guide/tool/GetTableTypeVersions':
    '1429a9e2e14493f25b142d94ce68d29f91df0d0ab19815749620b17c9a8e91e0',
  'tiny-http alone mcp-abap://guide/tool/DebugStartListener':
    '75f3122b7b6055f2f9ba88d54bcae6d4126ffe6fc81de904fb6dcc2fddd2c7ed',
  'tiny-http alone mcp-abap://guide/tool/DebugTakeOverListener':
    '450772003b069dbc42eb34414126f11cc7b5a15fcc8fba25312644aa4c0ac5de',
  'tiny-http alone mcp-abap://guide/tool/DebugWait':
    '7b6aeef0eb289da5e3344232eab137a0d857b7490a39c4fdf93dd00fa273331b',
  'tiny-http alone mcp-abap://guide/tool/DebugSetBreakpoints':
    'da227e0211bd225fa65126d07d8b06d37743ae5da2c2fc8677660cedf55b18f6',
  'tiny-http alone mcp-abap://guide/tool/DebugDeleteBreakpoint':
    'c7f87853968452cc6fe24bdc8eb43da1c869e3016aefe174f871be50f531d72d',
  'tiny-http alone mcp-abap://guide/tool/DebugListBreakpoints':
    'e7ac91cb098cf6dec434f91de9ac97b5135eae8e07df2d2b32cf3f1f38a4e11d',
  'tiny-http alone mcp-abap://guide/tool/DebugGetStack':
    'a08956726c4c0b699921d22517987e48046efefca7065b2cf51c6d5c07938d73',
  'tiny-http alone mcp-abap://guide/tool/DebugSetStackPosition':
    '7af4b1346fd55147d2a516cbb4159868f45e0182276cea531c248ffcc44388b2',
  'tiny-http alone mcp-abap://guide/tool/DebugGetVariables':
    'fbfa6290d636c3f05e95d4ce7eb542b5a6cdbc1f52b73f7c69ecf41a966da1e6',
  'tiny-http alone mcp-abap://guide/tool/DebugSetVariable':
    'a06b5e3f44dca23629eaa78043581d98b624125faa8e0bfeb092a1b41796d6de',
  'tiny-http alone mcp-abap://guide/tool/DebugStep':
    '43b3630ec6a8b9890152e1c22caada3a04c16b5891e52dc67e2d62a98a1d2379',
  'tiny-http alone mcp-abap://guide/tool/DebugStepToLine':
    '09078ffbc8a11f029e692f05d3da0bb1154679b356acd20140b57fa207df5b19',
  'tiny-http alone mcp-abap://guide/tool/DebugTerminate':
    '3e96b81e45fbfa726401e8209dbe28f6540f00d67fb5f43595bad8500ee8b855',
  'tiny-http alone mcp-abap://guide/tool/DebugSetSettings':
    'e55f4c63ad0610983b76c50b7ac608cdeb57abd4a9cd923d3e272d33989263d2',
  'tiny-http alone mcp-abap://guide/tool/DebugCreateWatchpoint':
    '80f4e7c9f07a2801616437e0700c475dbcbca93746158e0b04972c03a56fc87d',
  'tiny-http alone mcp-abap://guide/tool/DebugListWatchpoints':
    '419e0a7b96a6a7e1a31d0ffc4cd786e4236cc1758a818a5aaffc5daa6b6e0cdf',
  'tiny-http alone mcp-abap://guide/tool/DebugDeleteWatchpoint':
    'ce477dc18714e9270c91417d3e69c240886c11d03fc0d2ab9e74df3e2966d5ab',
  'tiny-http alone mcp-abap://guide/tool/DebugGetMemorySizes':
    '7a5ac63d955ef3ccfc0638e85c8e663b29a24838c0592ae2df38e8c04708579a',
  'tiny-http alone mcp-abap://guide/tool/DebugCreateMemorySnapshot':
    '6bf3c3641c0b567ce8e52fb7c3d24a644b8082b741ddc8632b31e039843f2255',
  'tiny-http alone mcp-abap://guide/tool/DebugStop':
    'ed15bb3425e9bcbbee8e788fedf7a667bb238cf73a5442a8e6adb0db67c6d9a6',
  'tiny-http alone mcp-abap://guide/tool/AmdpDebugStart':
    '5d6ceb7072f4594ffc388974fce06e9498a3923b9a0dc7afd4d00a3697542bb7',
  'tiny-http alone mcp-abap://guide/tool/AmdpDebugSetBreakpoints':
    'f542ebfde0b583181a7b7af50c9e3c886d2800aca0a3a9896b2d32c489678a48',
  'tiny-http alone mcp-abap://guide/tool/AmdpDebugWait':
    '8ce99bc826216f1408be73003205e4d8066f8d090e7c657725a733a3d24b5a3f',
  'tiny-http alone mcp-abap://guide/tool/AmdpDebugStep':
    '5f294d4733de3ed424351655404f3ef2aae78c3d7b246de237c9019b5c45df59',
  'tiny-http alone mcp-abap://guide/tool/AmdpDebugGetTable':
    'e7ccb94d4071fe846c6c17e2e78bd01ac6b53d2ffc75da4a287f7529d877a4bd',
  'tiny-http alone mcp-abap://guide/tool/AmdpDebugCancel':
    '62f93f728517d9491acb11cb4fde25007e3dbd622660f43ac451d9425e40fffc',
  'tiny-http alone mcp-abap://guide/tool/AmdpDebugStop':
    'c916cfea9b9c6a82c1542c8cba7d5bbe537529cc15b1fca87388e702a2787aca',
  'tiny-http alone mcp-abap://guide/tool/MemorySnapshotList':
    '0251cb79c268da127990a606c6812de8f2cef60f2ed7e91845d91469c05bd7e1',
  'tiny-http alone mcp-abap://guide/tool/MemorySnapshotGet':
    '84257a6a38382e3fc5f624a049e242c802dbcbe7de74ca54171f8f216396fa6c',
  'tiny-http alone mcp-abap://guide/tool/MemorySnapshotDelta':
    'dba27dcca8f983e0bb1d8fb756caa04453aeab315bbf819d2aab719979d64305',
  'tiny-http alone mcp-abap://guide/tool/SearchObject':
    '71d4de518513933be41590a6da67311032acd6709fb3ee80246ccfde5133bf3e',
  'tiny-http alone mcp-abap://guide/tool/SearchSource':
    '2516fce6fd47f26d130cf98ec86bb15500610c601cf854106f21e0b23cb2e0e2',
  'tiny-http alone mcp-abap://guide/tool/GetObjectsList':
    'de7806c6d1eb311861685205cad4893a67603478c99672accbd552de92477514',
  'tiny-http alone mcp-abap://guide/tool/GetObjectsByType':
    'de4f783e1bb85936eb214e907823a9e4cd5bced1cd9ada9e5819e9d2f49ea105',
  'tiny-http alone mcp-abap://guide/tool/ListAbapGitRepos':
    'd06fae8029056ded9f95ae155b52d6b765c26772df5701d380275eff8db29c2e',
  'tiny-http alone mcp-abap://guide/tool/CheckAbapGitExternalRepo':
    '81b0c076e0b6b6c6b23cbcf675c79c9541d044814a0e71b20eb013ee2a91f26d',
  'tiny-http alone mcp-abap://guide/tool/GetAbapGitStaging':
    '17642d24fdac4570fcc77d3f89cfad255c0966c1c6bea95c60ce86493f320042',
  'tiny-http alone mcp-abap://guide/tool/CheckAbapGitRepo':
    '3fa8556c0560e86ad1dc76e08a68c7c175a407918f41a683be7ab69dd7e31339',
  'tiny-http alone mcp-abap://guide/tool/GetAbapGitFile':
    '19fafa7ac4d2db80ba8df39761b8db36b5c866361fb799068d69939d3a91ed6a',
  'tiny-http alone mcp-abap://guide/tool/LinkAbapGitRepo':
    '759f38aee3bcef2df9028ac1d0f54bff868b3ae4d7a2925dac5cd4abb691646c',
  'tiny-http alone mcp-abap://guide/tool/UnlinkAbapGitRepo':
    '2b546f2724dcc2b94ee93b34bfcba45699a5d7115dcf9c69ded0784a7a34caab',
  'tiny-http alone mcp-abap://guide/tool/PullAbapGitRepo':
    'c43f831567a64fbf9108aaec7b0b205f9562c82890701c255019f9362a00f491',
  'tiny-http alone mcp-abap://guide/tool/PushAbapGitRepo':
    'befba1fc38816937ad963dad3e8ae917e3346e1142af51bf291b17313eb97d7d',
  'tiny-http alone mcp-abap://guide/tool/SwitchAbapGitBranch':
    '4b1bb5f23e6686c2ec64265f7760a56c1786cfa14887598d9a4164cc2a761eb4',
  'tiny-http-ro library mcp-abap://guide/index':
    '6bcfca6707ae56bb8ff7d42edc3229b0f866d1fe557f4343b719a97e0f62a35f',
  'tiny-http-ro library mcp-abap://guide/scripts':
    '8cd6eed72d2ec538fca499e16e4b04e10a8a96e15d8069e0dbd98d3933afe625',
  'tiny-http-ro library mcp-abap://guide/tool-search':
    'f8ef0dda30efbe809aa28baba0e0f3e8f9f1df9f95f27509ccd290cfe8a842c9',
  'tiny-http-ro library mcp-abap://guide/tools/class-interface':
    '4dc6c4d6105ad06415793e14a7a94a590516da2c5abd3c78eb863697b386d3d1',
  'tiny-http-ro library mcp-abap://guide/tools/program-include':
    '5a13ab55b5d652fe5a4ac2575860b3d1149a99ec1c9d5950a0b726e272ba7fd1',
  'tiny-http-ro library mcp-abap://guide/tools/function':
    'e2c932c01127ac3ed341ebd55ae00d14e2fa9205437de8bb3831417cb74d418e',
  'tiny-http-ro library mcp-abap://guide/tools/cds':
    'dc2bb183c744835fa306909b8ce2a84812a391fc390becd1ca0402d98a6e8455',
  'tiny-http-ro library mcp-abap://guide/tools/ddic':
    'ee7130f6f59e5818aaaaff326204680b857c29a4ba506c0a7d37abb4f16e5e24',
  'tiny-http-ro library mcp-abap://guide/tools/rap':
    '2ea875575259e4cf36b574409c38d741adaa08c85f081c818cbd0c7d3f82be9d',
  'tiny-http-ro library mcp-abap://guide/tools/package':
    'c7bf6d2024c46c896b792be2cea71709df5754e2986ffbdff87784690a807850',
  'tiny-http-ro library mcp-abap://guide/tools/transport':
    '9998755319fff5f1be08e597d80ac5339a2bf7ea982af9084bd85256d88b94c4',
  'tiny-http-ro library mcp-abap://guide/tools/search':
    '8c6ad6d036dce76eb6b7f9791a8d639b2afa3046c46d41618020c9f714fd1b0d',
  'tiny-http-ro library mcp-abap://guide/tools/debugger':
    '6700de63e3b00abf7fe46a91b0d339683e82292d6736ca9038a2b4c69e78aa38',
  'tiny-http-ro library mcp-abap://guide/tools/runtime-trace':
    'd5297b3ee09f872162fca842afa5b3176cb0a0ebe99fe0134cadf84f482463e3',
  'tiny-http-ro library mcp-abap://guide/tools/scripts-resources':
    '48e2e6ef15e69cb4ecded12f79d06fdfd18ed0133985d65dda0476f2d89a2404',
  'tiny-http-ro library mcp-abap://guide/usecase/analytics/explain-report':
    'e2628fd714f44655bc84e289fe4b46389dd01b187cc58eac9773dad333af897a',
  'tiny-http-ro library mcp-abap://guide/usecase/analytics/change-impact':
    'f46392af38806de3ef8e940649ae0dffda9ea78ab2ab8a31e8f8f202d97d886d',
  'tiny-http-ro library mcp-abap://guide/usecase/analytics/find-usages':
    'fcc20fa912ad79501d08f103f35720d7c2fe7cd40061efc8b7654b9f27eb1f62',
  'tiny-http-ro library mcp-abap://guide/usecase/analytics/document-development':
    '49dfcc5cff1e2d29f019952dc607eb64ab439c40bf8101492cd31bbb969e8136',
  'tiny-http-ro library mcp-abap://guide/usecase/support/dump-analysis':
    '5081beeef6ce98fc9c1b55c2158d74dc00b61ae76881ef782ef22a2dcb2f6bac',
  'tiny-http-ro library mcp-abap://guide/tool/GetPackageContents':
    '818acaaaae67123e891f5c0a4906d28af833e4c3fa5e6b7c183510250280d62f',
  'tiny-http-ro library mcp-abap://guide/tool/GetInclude':
    '843c775fc49c520716e66d4a3a44a123d551873ccb101d97ddef55e5e78e7cb3',
  'tiny-http-ro library mcp-abap://guide/tool/GetIncludesList':
    'd5f405d55256564cccd4bc08f1b75a8a4116b15ac07441ade75f455cf14ae089',
  'tiny-http-ro library mcp-abap://guide/tool/GetMainPrograms':
    '8077563085586fc2c3cc6e36f2a0665b732dbb31b5a9b621e35e3c1d7ef646a0',
  'tiny-http-ro library mcp-abap://guide/tool/GetTypeGroup':
    'f8fbca9e191f17df5eeaed2f921e659fd89a0ecb478cae3d42f0d4798168564d',
  'tiny-http-ro library mcp-abap://guide/tool/GetEnhancements':
    'fd646e12a9ede1a54dd60609935bbcc9379ea61d81f88703632342c8c69b6ab3',
  'tiny-http-ro library mcp-abap://guide/tool/GetEnhancementSpot':
    '595d66704567dc1f42014b8846e44baf85f0036420d18d41195614d681f3c16b',
  'tiny-http-ro library mcp-abap://guide/tool/GetEnhancementImpl':
    '6c6ed65b4ea3f8e82185788d90317242e72632c89283de20e5d79c142c61d473',
  'tiny-http-ro library mcp-abap://guide/tool/GetTransport':
    'e5a541b10408a69b98bf4f21764c4b0f54b014e160440a398aa31ffaa0a2cb24',
  'tiny-http-ro library mcp-abap://guide/tool/ListTransports':
    'b9ee2cf6324e8ba68c82e614e373395e8c5010410a25e14ebf137c823b0c20ef',
  'tiny-http-ro library mcp-abap://guide/tool/ReadTransportObjects':
    '80dabdbdd2acaeca2a3d67c59f3e2083f2042a533b1be49c5dd76eac531d0cd8',
  'tiny-http-ro library mcp-abap://guide/tool/ReadTransportActionLog':
    'a6740d825f3cf1132cd6a4c63266902cc3d187ee532a7d10d0bf757366a121a8',
  'tiny-http-ro library mcp-abap://guide/tool/GetStructuresList':
    '6b2f5e90afc8e62195e91d42c24c63c291dea4a1af517b7e41a124b7b17907d3',
  'tiny-http-ro library mcp-abap://guide/tool/GetObjectVersions':
    '898920ed556ef39f60cba4c02516fb7bc339a931f1aa81a2011768ca0a17d640',
  'tiny-http-ro library mcp-abap://guide/tool/GetObjectDraft':
    '53e06491dbf34ea639ac4d2bc6388e196405956fa4c72367ce714d42713f416e',
  'tiny-http-ro library mcp-abap://guide/tool/GetObjectVersionSource':
    'b86b25005ae6fda0e89bed09190bcde6cbf8fbcb3a73f40494e2cb45b919f7ad',
  'tiny-http-ro library mcp-abap://guide/tool/GetObjectVersionDiff':
    'cbda13a9f5cf1cce9ed19c653671b21690cc76d1a967c9027eddbb5be2a0f3cb',
  'tiny-http-ro library mcp-abap://guide/tool/ListFunctionGroupIncludes':
    'dc0f31c3c3975d2507a016eca4e0833da8574aa19b312e84fb0aab5fc77ac504',
  'tiny-http-ro library mcp-abap://guide/tool/ListFunctionModules':
    '326fe104216deef260f3e4312d3bb978ad762a9c5d876feafbe0dad1995a5e2f',
  'tiny-http-ro library mcp-abap://guide/tool/GetBehaviorDefinition':
    'cbf189c70065a28c5ba72e14b60e3e39105b2e1d7e012d20d1dcb78e6f1e74c0',
  'tiny-http-ro library mcp-abap://guide/tool/GetBehaviorImplementation':
    '85a9205eccda07e8bd4518ced588d020d8a03d76d4f6d980d391128002570304',
  'tiny-http-ro library mcp-abap://guide/tool/GetClass':
    '9a6235d2a1233361212100100c5076f425a1c47813f2e93a53c26f3b66f36014',
  'tiny-http-ro library mcp-abap://guide/tool/GetLocalDefinitions':
    '5e93423ab0e3ee9690f08e8950a0a51838af0069a36b27236ee011d4b8a4513b',
  'tiny-http-ro library mcp-abap://guide/tool/GetLocalTypes':
    '0a4638c0939c2ea9edb17c000b1955249b146914e77fed0a22edc55e0c597ade',
  'tiny-http-ro library mcp-abap://guide/tool/GetLocalMacros':
    '3e819809a6a75f0e54e37801db969fc9641bf10cbf0ce350433f94f947f1ebfa',
  'tiny-http-ro library mcp-abap://guide/tool/GetLocalTestClass':
    '293ce03ec60e0ad48412a62ad066f8dcd3627f439f11ba8bf460e1b35f271aa5',
  'tiny-http-ro library mcp-abap://guide/tool/GetDataElement':
    '71b786c44d609f2dad79f3ff5da2a0fb20dca13c245a1ae19a260c912a9b39e1',
  'tiny-http-ro library mcp-abap://guide/tool/GetDdl':
    '265850b037d4a7d6d9885d076ea5ce06944f36c4692471c9acbc889fd0d1407d',
  'tiny-http-ro library mcp-abap://guide/tool/GetDomain':
    'b1a8f3cf957598cde10a7572ec5195bdfaef081d5cbfb51109ee56483fcac66d',
  'tiny-http-ro library mcp-abap://guide/tool/GetTableSettings':
    '1f6f9eea317c2ddc1f418e1f166f707446b1e42fa2b30cbf5671b899f47fa87a',
  'tiny-http-ro library mcp-abap://guide/tool/GetDdicFields':
    'b8d758d02929f08d2d12c68bc134a158aa3d9aeb5c63a0ee033b9fb627ed2020',
  'tiny-http-ro library mcp-abap://guide/tool/GetTableType':
    'f70280ae26d8952f91dc1a409d188b02bae7fad56b49a5848bb194707f6f7801',
  'tiny-http-ro library mcp-abap://guide/tool/GetTextElements':
    'a9dc83b450195f4e04949d7857e5e8b97ce05b1f4d161a2517a279b1731af6e0',
  'tiny-http-ro library mcp-abap://guide/tool/GetFunctionGroup':
    'd8978b3b9129bddd1a5a45a62ae0db7a6007fbdca03fc6b136b29558a64ee784',
  'tiny-http-ro library mcp-abap://guide/tool/GetFunctionInclude':
    '55cb82c3446caa8ddf895cbfa547867ad9c415658a934e310ffaee9d288cafff',
  'tiny-http-ro library mcp-abap://guide/tool/GetFunctionModule':
    'dca7913afb5869e1ac8f8a586cb9da92164b3e3ab963c4a9c9ba90a4fcc06177',
  'tiny-http-ro library mcp-abap://guide/tool/GetInterface':
    '8a0d1e1553186db41b75f97160442993e5cc523965ecf1a882439c15c9e0c3e0',
  'tiny-http-ro library mcp-abap://guide/tool/GetMessageClass':
    'c00044f288e909630fac4c6c398f8d18df15ac415275be68c849ee46e7eb2a0e',
  'tiny-http-ro library mcp-abap://guide/tool/GetMessageClassMessage':
    'b2115a9ff5a6a8894c5874e9bb6c2ecdae9076ecd64497ca7d78076ed5579210',
  'tiny-http-ro library mcp-abap://guide/tool/GetMetadataExtension':
    '96017fc9e0fd6abcd226bd4e7d8f7a4a57ade85d3345e6551e4b1f1e075a584b',
  'tiny-http-ro library mcp-abap://guide/tool/GetPackage':
    '2d70ffc884225f5e663951dc56073d1742fd15ef53a2d0d724174ca46e79397c',
  'tiny-http-ro library mcp-abap://guide/tool/GetProgram':
    'b8832061b53cfa6b5c16ca9151c9383486e11752b9f1694c8551509ed611b444',
  'tiny-http-ro library mcp-abap://guide/tool/GetServiceBinding':
    '006975d18a499434c7e5a1aff57e88fd08531d263a49050f15b8f4562fb249a0',
  'tiny-http-ro library mcp-abap://guide/tool/GetServiceDefinition':
    '9cb3bcab2cc42e20409aae00370504d7fda541a2e9083a76d5492096375aa859',
  'tiny-http-ro library mcp-abap://guide/tool/GetStructure':
    '0befdb0c57cd7ff45a35d248a6fb584f35a20ab539cc4c93615fbcfcc2b1a40c',
  'tiny-http-ro library mcp-abap://guide/tool/GetTable':
    'fb20868fd3b3ad2ff3c3790085b9c196a42d3efc39be0e5f6cceeca877f54def',
  'tiny-http-ro library mcp-abap://guide/tool/GetUnitTestResult':
    '29b5139da8e17e972411d50dfd0cb056cd181e5df595098958588c74fdb76023',
  'tiny-http-ro library mcp-abap://guide/tool/CheckBehaviorDefinition':
    'd69cfefaf5db8abeacf81066a95afc67761767b8c9102cf8dccc607e1eb4d80f',
  'tiny-http-ro library mcp-abap://guide/tool/CheckClass':
    '78e62622ea1a12783d2bd02c78168578b2b0ad92871eecec6cd615fe6770080c',
  'tiny-http-ro library mcp-abap://guide/tool/CheckDataElement':
    'cdada196ec869e4487dc01f0a26bcf1c8927383990dcb00b275069501c146751',
  'tiny-http-ro library mcp-abap://guide/tool/CheckDdl':
    '742317d77c4661e160b7c7dce21a2866db0b37a64a6fa38c4a321b05ff0300f4',
  'tiny-http-ro library mcp-abap://guide/tool/CheckMetadataExtension':
    'd079def726598dfb73a5629188e539800ab3dec01fe681a40dbfa509487dc5ef',
  'tiny-http-ro library mcp-abap://guide/tool/CheckDomain':
    'df3e431f23747dc8782bad0484bcd5c698a0ef56eeda754f64b301b22ee96ef7',
  'tiny-http-ro library mcp-abap://guide/tool/CheckFunctionGroup':
    '848fb3ef13f275daad5b17d0ef54efc7bc1fda0a28518deecc0c257438967d26',
  'tiny-http-ro library mcp-abap://guide/tool/CheckFunctionModule':
    '95dcad39f958d42f04145dfc3eec655eafaa79b891eb8bff51c460f6f5bf6d30',
  'tiny-http-ro library mcp-abap://guide/tool/CheckInterface':
    'ff38956ca85dfc587c161e00b0e86c398fbe854290b816b1a4329d9100eadbd5',
  'tiny-http-ro library mcp-abap://guide/tool/CheckPackage':
    'fdd5740ba15bdea97beaef761aeb1203149c295bce16500b03e11f5c675ee580',
  'tiny-http-ro library mcp-abap://guide/tool/CheckProgram':
    'df9e42d8a61bc9dab858cd59b8db935abbfd36c8fcc226f58069b7ddb22ce037',
  'tiny-http-ro library mcp-abap://guide/tool/CheckStructure':
    '8b3b0ac695991ecff9061e4133a61fb220a3c2641a7bc1ee473fcbf72392edbf',
  'tiny-http-ro library mcp-abap://guide/tool/CheckTable':
    'a453f243d45ef07ff0e6c4ede82b13b8657745d7c5a775cc6db224ef88064237',
  'tiny-http-ro library mcp-abap://guide/tool/CheckTableType':
    '203d72779d71062ad60ca8949de3a1a24dd79f8db1367630437a2fb43fcd37ca',
  'tiny-http-ro library mcp-abap://guide/tool/ListServiceBindingTypes':
    '7970bacfbd2ea3da076c1c536d013425447681ee0dd55a89818e5996c039c1b1',
  'tiny-http-ro library mcp-abap://guide/tool/ValidateServiceBinding':
    'b36a1775baac3eaab4950fb73216b1eb39f0c20819c36eaef04a154a9ef356be',
  'tiny-http-ro library mcp-abap://guide/tool/GetClassVersions':
    'de34d0db2e8747fa272cbc4666633d8f05524e1573d6f08baf34ffc7b307c801',
  'tiny-http-ro library mcp-abap://guide/tool/GetClassVersionSource':
    '2f82ba91f8e9df7467171fca91b1d36a686e018603dfa6d4c26836d5a4bad911',
  'tiny-http-ro library mcp-abap://guide/tool/GetClassVersionDiff':
    'c6b13755bde527a0cc95555c15f8331a28e4e71a5a7a6c46b860990989a6c9da',
  'tiny-http-ro library mcp-abap://guide/tool/GetProgramVersions':
    '0570750f76a76287ca66b4b65cda2bc9398e90e0511552a1f0e2017731210247',
  'tiny-http-ro library mcp-abap://guide/tool/GetProgramVersionSource':
    'cbb73759cab4b625cc58ea22b08191dfd03489c94f9aae785d0a6fecc23839e5',
  'tiny-http-ro library mcp-abap://guide/tool/GetProgramVersionDiff':
    '3827ce68b8bf69c0899bceea93de52c0f71f4e40b618411647f90b516f5b6753',
  'tiny-http-ro library mcp-abap://guide/tool/GetInterfaceVersions':
    '736b2c3f5e085fcdf674d8d26b26870f40acc5b40375706d015a3fb26c86c90e',
  'tiny-http-ro library mcp-abap://guide/tool/GetInterfaceVersionSource':
    '0b3020ee19ff3a1e91f13a9ff0522c3f9387c71c46d759b8649a3dd6e68a6469',
  'tiny-http-ro library mcp-abap://guide/tool/GetInterfaceVersionDiff':
    '2c8b714e2825c64cd444957d4007b4f9d88211974be6c1b95c3636a6986edeea',
  'tiny-http-ro library mcp-abap://guide/tool/GetFunctionModuleVersions':
    'f20e422244cca37e7e61c7508d1734dd270a6f618d2ac6febf4e162fbe97568f',
  'tiny-http-ro library mcp-abap://guide/tool/GetFunctionModuleVersionSource':
    'd4ee4cf1e7d407e09e3bce2b83db3e8817ef99f3bcccfa9a5a6a37560b6765e8',
  'tiny-http-ro library mcp-abap://guide/tool/GetFunctionModuleVersionDiff':
    '97defb2cd1fd44b822a2f051790279723c85f5d5e445130e7511c42b64705fc0',
  'tiny-http-ro library mcp-abap://guide/tool/GetTableVersions':
    '54014316564afb45258badf6fcf683d3f3337d8747bd55bcb5ac1a89555a4226',
  'tiny-http-ro library mcp-abap://guide/tool/GetTableVersionSource':
    '89b756174e312efecc34d2bfa09a85d8d1dfd0cc6e73148f0ed681ae02035f23',
  'tiny-http-ro library mcp-abap://guide/tool/GetTableVersionDiff':
    '9d31b57165f51a37949767bbfa57c2c13a3cddfffa4e3533ef494894401e21ad',
  'tiny-http-ro library mcp-abap://guide/tool/GetStructureVersions':
    'b77a4624000552714f26dbb50d4fd87ad63cb7aa5082c6e4a6696dcf7af2476b',
  'tiny-http-ro library mcp-abap://guide/tool/GetStructureVersionSource':
    'd5db9b588e92124a83182e1e5b2fab9ed8f5a16445d915e48589236af05113c0',
  'tiny-http-ro library mcp-abap://guide/tool/GetStructureVersionDiff':
    '2edf488141ba97d4eb2377810b5c9e9a8bc68f912a1d619f6341a262e5f8664a',
  'tiny-http-ro library mcp-abap://guide/tool/GetDdlVersions':
    '77110a47e7c32036cc745adc0a3c90999edb3bfc08e933d65f6bb341ec025e8e',
  'tiny-http-ro library mcp-abap://guide/tool/GetDdlVersionSource':
    '33e0bb70c0d624ae46c33214405f1f191cee52eeeda14e1215cc7a9699e774d4',
  'tiny-http-ro library mcp-abap://guide/tool/GetDdlVersionDiff':
    '43b7cecf6fac40d9382d06c41de583e3e3e884660e754a7daeff99df9f15df23',
  'tiny-http-ro library mcp-abap://guide/tool/GetBehaviorDefinitionVersions':
    '9f19c992ccdb35a2af440735f3d97cd07f621b74c05cd885991bf5667c1eadbb',
  'tiny-http-ro library mcp-abap://guide/tool/GetBehaviorDefinitionVersionSource':
    '04c719dba2b663cd8d0ce8fdae515ad9d16b5d02297a5a15f0f5344533a803c7',
  'tiny-http-ro library mcp-abap://guide/tool/GetBehaviorDefinitionVersionDiff':
    '8c90b8ab7297cc3896b6dfba054834d21909c72164ea5aeaf5e70e9c1e2299d4',
  'tiny-http-ro library mcp-abap://guide/tool/GetMetadataExtensionVersions':
    'eaa6a61033e7cc8be8e64673e17a31f7808abf2bbecf576eeed2e27bea6f0b6b',
  'tiny-http-ro library mcp-abap://guide/tool/GetMetadataExtensionVersionSource':
    'bc15f7c3345f0d9b382579348dad65beaf20fcdc7e3cd10e7c8eadf098c07c2f',
  'tiny-http-ro library mcp-abap://guide/tool/GetMetadataExtensionVersionDiff':
    '78832a2e640e630cfc337e6892d3657843a10204f626a9f071aa606eb27f254d',
  'tiny-http-ro library mcp-abap://guide/tool/GetTypeGroupVersions':
    '00758c1c9b6b49c57e238278dcd16c099c013ac2016782c48cb32b75d19245cc',
  'tiny-http-ro library mcp-abap://guide/tool/GetTypeGroupVersionSource':
    '5c6e283c90326f8da29351cbd168dd75bb469fb2d28e10fa4474fd8223b19f38',
  'tiny-http-ro library mcp-abap://guide/tool/GetTypeGroupVersionDiff':
    'bcf460213550de968088af42d3e255c1e498919cc113c05aae56cae1469f78de',
  'tiny-http-ro library mcp-abap://guide/tool/GetTableTypeVersions':
    '1429a9e2e14493f25b142d94ce68d29f91df0d0ab19815749620b17c9a8e91e0',
  'tiny-http-ro library mcp-abap://guide/tool/MemorySnapshotList':
    '0251cb79c268da127990a606c6812de8f2cef60f2ed7e91845d91469c05bd7e1',
  'tiny-http-ro library mcp-abap://guide/tool/MemorySnapshotGet':
    '84257a6a38382e3fc5f624a049e242c802dbcbe7de74ca54171f8f216396fa6c',
  'tiny-http-ro library mcp-abap://guide/tool/MemorySnapshotDelta':
    'dba27dcca8f983e0bb1d8fb756caa04453aeab315bbf819d2aab719979d64305',
  'tiny-http-ro library mcp-abap://guide/tool/GetServiceBindingPreviewUrl':
    '6ee04e106331c6bfe4ff69a76399db537d482e3ce8596f78f0c460e895ece81a',
  'tiny-http-ro library mcp-abap://guide/tool/GetTypeInfo':
    '6a767a5d44f29b1ed77ceade5d0ec788b250e0e872d3454ea20c697c3ad7ddc2',
  'tiny-http-ro library mcp-abap://guide/tool/GetTransaction':
    'ee54efad786e439d0863af00a30b1d37854524085990473875af290fc55d280a',
  'tiny-http-ro library mcp-abap://guide/tool/RuntimeListProfilerTraceFiles':
    'f06bc46731fdd74318bea63995ac31569db945686e65ceb42f3fa10de1b877a4',
  'tiny-http-ro library mcp-abap://guide/tool/RuntimeGetProfilerTraceData':
    '9b21bacad885bd16185a0d9586c04ac14e3e998dfa5d4fbdf5be0d3f5b4b3a81',
  'tiny-http-ro library mcp-abap://guide/tool/RuntimeGetDumpById':
    '501d16a896db79e5d8771959936789e18bce571ac4a00ad9ecc09f964bd45b3b',
  'tiny-http-ro library mcp-abap://guide/tool/RunATC':
    '81967feaa10a66036e3a284d3b51677a0dd769cb971a0b53f5c04d97a73427bf',
  'tiny-http-ro library mcp-abap://guide/tool/GetATCRunStatus':
    'b8025ae648fb8859ed6f8f466630c99f12d18694797703a6ca6a7ebcc0c6086b',
  'tiny-http-ro library mcp-abap://guide/tool/GetATCFindings':
    'dce3eb9066286ba952f7618ad9c3a086dc30beb2bf73b44e5c1abc22d0f26f0c',
  'tiny-http-ro library mcp-abap://guide/tool/ListATCResults':
    'c2c10c420f2cf5af9956c858efd33960e6d29c064fb6336ef097c4c31fff6405',
  'tiny-http-ro library mcp-abap://guide/tool/GetATCResult':
    '942675dcf4c632a552ac8501ccdf30dc45fa3f298b1759d0daf47e1c5836c657',
  'tiny-http-ro library mcp-abap://guide/tool/RuntimeAnalyzeProfilerTrace':
    '7ff05862b4066c83605c63723edde1c970fc196db42b92f53c7ab9a1d59b9f44',
  'tiny-http-ro library mcp-abap://guide/tool/RuntimeListFeeds':
    'c1114a511a039f262814ca6d992638bb377d34ee074367af650d475b7ed44270',
  'tiny-http-ro library mcp-abap://guide/tool/GetAbapKeywordDocumentation':
    'f8f06e809b0074c29cceeecf247bd452381fce4acde10c00bf6052249f77d87e',
  'tiny-http-ro library mcp-abap://guide/tool/RuntimeListSystemMessages':
    'a0a23920de409125be481d186326cdeedb3547ce44926b6363126a342439534f',
  'tiny-http-ro library mcp-abap://guide/tool/RuntimeGetGatewayErrorLog':
    'fefc92b5bda6535b7e4aa0b95d44960da75e96c8804a0273692e22d720489086',
  'tiny-http-ro library mcp-abap://guide/tool/GetWhereUsed':
    '8e6d0d35184d5db98fa1ee4c24921f1a8d8d843d9ed8037e182335ad7a892a89',
  'tiny-http-ro library mcp-abap://guide/tool/GetObjectInfo':
    'b80841ab3176a376fbf1438a8ca93894e171302dbfb765226f6d360ac7ceeb72',
  'tiny-http-ro library mcp-abap://guide/tool/GetInactiveObjects':
    'de0e1150995fa60bcc695dba56067f26944e0f89074179e13d137b974b03dfc1',
  'tiny-http-ro library mcp-abap://guide/tool/GetAdtTypes':
    '7aa8e48599af6de13d25510ff61996e7c750772728ff69b89c736723433cfea5',
  'tiny-http-ro library mcp-abap://guide/tool/GetObjectStructure':
    'd0d72582af65d8be9495ee594a62ea9ea03faafbc872189637e29b7fefcff23e',
  'tiny-http-ro library mcp-abap://guide/tool/GetObjectOutline':
    '0da415097e95c5e0b5dd5b6db85697109e84a6d35098d0d2cdc8967cea6b9b8a',
  'tiny-http-ro library mcp-abap://guide/tool/GetSourcePart':
    '33264477dbabe47af60812a8a5fdf4d34a5a387c63db600272830261c9a1f3f1',
  'tiny-http-ro library mcp-abap://guide/tool/GetObjectNodeFromCache':
    'd25cdc3ed7c9d55d948260b1f7f62a365b4d1603f3f03a0fb92cfa4e2f594a81',
  'tiny-http-ro library mcp-abap://guide/tool/DescribeByList':
    '4c165b9f0c1dc9d492353173bcd26cc8eea7c7c7c6a188825db7840d1b1f9905',
  'tiny-http-ro library mcp-abap://guide/tool/GetPackageTree':
    'f31f7a085321fa057b3cf311bd59ebda35ece20e911adf9e2d9af993743dd2e3',
  'tiny-http-ro library mcp-abap://guide/tool/GetTableContents':
    '0e1e2759118eb97459ee894cb64bfacabfa501c3d19739bd090963334e39f6aa',
  'tiny-http-ro library mcp-abap://guide/tool/GetSqlQuery':
    '2a7f90ed183c635a522b42314ccb9da811834c20bbf152f1f4c39f8eb534059f',
  'tiny-http-ro library mcp-abap://guide/tool/SearchObject':
    '71d4de518513933be41590a6da67311032acd6709fb3ee80246ccfde5133bf3e',
  'tiny-http-ro library mcp-abap://guide/tool/SearchSource':
    '2516fce6fd47f26d130cf98ec86bb15500610c601cf854106f21e0b23cb2e0e2',
  'tiny-http-ro library mcp-abap://guide/tool/GetObjectsList':
    'de7806c6d1eb311861685205cad4893a67603478c99672accbd552de92477514',
  'tiny-http-ro library mcp-abap://guide/tool/GetObjectsByType':
    'de4f783e1bb85936eb214e907823a9e4cd5bced1cd9ada9e5819e9d2f49ea105',
  'tiny-http-ro library mcp-abap://guide/tool/ListAbapGitRepos':
    'd06fae8029056ded9f95ae155b52d6b765c26772df5701d380275eff8db29c2e',
  'tiny-http-ro library mcp-abap://guide/tool/CheckAbapGitExternalRepo':
    '81b0c076e0b6b6c6b23cbcf675c79c9541d044814a0e71b20eb013ee2a91f26d',
  'tiny-http-ro library mcp-abap://guide/tool/GetAbapGitStaging':
    '17642d24fdac4570fcc77d3f89cfad255c0966c1c6bea95c60ce86493f320042',
  'tiny-http-ro library mcp-abap://guide/tool/CheckAbapGitRepo':
    '3fa8556c0560e86ad1dc76e08a68c7c175a407918f41a683be7ab69dd7e31339',
  'tiny-http-ro library mcp-abap://guide/tool/GetAbapGitFile':
    '19fafa7ac4d2db80ba8df39761b8db36b5c866361fb799068d69939d3a91ed6a',
  'tiny-http-ro alone mcp-abap://guide/index':
    '3e01e2281377c34ddd43c318b8d109bccce0a1e323cc186481d147a0d0ae6ee5',
  'tiny-http-ro alone mcp-abap://guide/scripts':
    '2a385d0aaabd5eaf4d4844f70d9798ec07ffd9af6a9689454c0d19ad0d7f2d18',
  'tiny-http-ro alone mcp-abap://guide/tool-search':
    'f8ef0dda30efbe809aa28baba0e0f3e8f9f1df9f95f27509ccd290cfe8a842c9',
  'tiny-http-ro alone mcp-abap://guide/tools/class-interface':
    '4dc6c4d6105ad06415793e14a7a94a590516da2c5abd3c78eb863697b386d3d1',
  'tiny-http-ro alone mcp-abap://guide/tools/program-include':
    '5a13ab55b5d652fe5a4ac2575860b3d1149a99ec1c9d5950a0b726e272ba7fd1',
  'tiny-http-ro alone mcp-abap://guide/tools/function':
    'e2c932c01127ac3ed341ebd55ae00d14e2fa9205437de8bb3831417cb74d418e',
  'tiny-http-ro alone mcp-abap://guide/tools/cds':
    'dc2bb183c744835fa306909b8ce2a84812a391fc390becd1ca0402d98a6e8455',
  'tiny-http-ro alone mcp-abap://guide/tools/ddic':
    'ee7130f6f59e5818aaaaff326204680b857c29a4ba506c0a7d37abb4f16e5e24',
  'tiny-http-ro alone mcp-abap://guide/tools/rap':
    '2ea875575259e4cf36b574409c38d741adaa08c85f081c818cbd0c7d3f82be9d',
  'tiny-http-ro alone mcp-abap://guide/tools/package':
    'c7bf6d2024c46c896b792be2cea71709df5754e2986ffbdff87784690a807850',
  'tiny-http-ro alone mcp-abap://guide/tools/transport':
    '9998755319fff5f1be08e597d80ac5339a2bf7ea982af9084bd85256d88b94c4',
  'tiny-http-ro alone mcp-abap://guide/tools/search':
    '8c6ad6d036dce76eb6b7f9791a8d639b2afa3046c46d41618020c9f714fd1b0d',
  'tiny-http-ro alone mcp-abap://guide/tools/debugger':
    '6700de63e3b00abf7fe46a91b0d339683e82292d6736ca9038a2b4c69e78aa38',
  'tiny-http-ro alone mcp-abap://guide/tools/runtime-trace':
    'd5297b3ee09f872162fca842afa5b3176cb0a0ebe99fe0134cadf84f482463e3',
  'tiny-http-ro alone mcp-abap://guide/tools/scripts-resources':
    '48e2e6ef15e69cb4ecded12f79d06fdfd18ed0133985d65dda0476f2d89a2404',
  'tiny-http-ro alone mcp-abap://guide/usecase/analytics/explain-report':
    '7e8f76d07896549a320dfd4e0eeeaf02bd4c68ab2006a4254fc70b270549b738',
  'tiny-http-ro alone mcp-abap://guide/usecase/analytics/change-impact':
    '68e1d1035cfe6382869799ef637aac92ef8c001a400ac8e9dbfd135609da902a',
  'tiny-http-ro alone mcp-abap://guide/usecase/analytics/find-usages':
    '2c865ab5c040462aab823ea056c351bbab0eb06ab06f886224c9ca0be06b5263',
  'tiny-http-ro alone mcp-abap://guide/usecase/analytics/document-development':
    '6483ff070328ed7840a1849f6b1e3a3b26a47de5a82a9ec02cd5bf26b5971c78',
  'tiny-http-ro alone mcp-abap://guide/usecase/support/dump-analysis':
    'cd73e9b358be352d4e2e4f304ec080d5125574600edb4c73754615896c211ea4',
  'tiny-http-ro alone mcp-abap://guide/tool/GetPackageContents':
    '818acaaaae67123e891f5c0a4906d28af833e4c3fa5e6b7c183510250280d62f',
  'tiny-http-ro alone mcp-abap://guide/tool/GetInclude':
    '843c775fc49c520716e66d4a3a44a123d551873ccb101d97ddef55e5e78e7cb3',
  'tiny-http-ro alone mcp-abap://guide/tool/GetIncludesList':
    'd5f405d55256564cccd4bc08f1b75a8a4116b15ac07441ade75f455cf14ae089',
  'tiny-http-ro alone mcp-abap://guide/tool/GetMainPrograms':
    '8077563085586fc2c3cc6e36f2a0665b732dbb31b5a9b621e35e3c1d7ef646a0',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTypeGroup':
    'f8fbca9e191f17df5eeaed2f921e659fd89a0ecb478cae3d42f0d4798168564d',
  'tiny-http-ro alone mcp-abap://guide/tool/GetEnhancements':
    'fd646e12a9ede1a54dd60609935bbcc9379ea61d81f88703632342c8c69b6ab3',
  'tiny-http-ro alone mcp-abap://guide/tool/GetEnhancementSpot':
    '595d66704567dc1f42014b8846e44baf85f0036420d18d41195614d681f3c16b',
  'tiny-http-ro alone mcp-abap://guide/tool/GetEnhancementImpl':
    '6c6ed65b4ea3f8e82185788d90317242e72632c89283de20e5d79c142c61d473',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTransport':
    'e5a541b10408a69b98bf4f21764c4b0f54b014e160440a398aa31ffaa0a2cb24',
  'tiny-http-ro alone mcp-abap://guide/tool/ListTransports':
    'b9ee2cf6324e8ba68c82e614e373395e8c5010410a25e14ebf137c823b0c20ef',
  'tiny-http-ro alone mcp-abap://guide/tool/ReadTransportObjects':
    '80dabdbdd2acaeca2a3d67c59f3e2083f2042a533b1be49c5dd76eac531d0cd8',
  'tiny-http-ro alone mcp-abap://guide/tool/ReadTransportActionLog':
    'a6740d825f3cf1132cd6a4c63266902cc3d187ee532a7d10d0bf757366a121a8',
  'tiny-http-ro alone mcp-abap://guide/tool/GetStructuresList':
    '6b2f5e90afc8e62195e91d42c24c63c291dea4a1af517b7e41a124b7b17907d3',
  'tiny-http-ro alone mcp-abap://guide/tool/GetObjectVersions':
    '898920ed556ef39f60cba4c02516fb7bc339a931f1aa81a2011768ca0a17d640',
  'tiny-http-ro alone mcp-abap://guide/tool/GetObjectDraft':
    '53e06491dbf34ea639ac4d2bc6388e196405956fa4c72367ce714d42713f416e',
  'tiny-http-ro alone mcp-abap://guide/tool/GetObjectVersionSource':
    'b86b25005ae6fda0e89bed09190bcde6cbf8fbcb3a73f40494e2cb45b919f7ad',
  'tiny-http-ro alone mcp-abap://guide/tool/GetObjectVersionDiff':
    'cbda13a9f5cf1cce9ed19c653671b21690cc76d1a967c9027eddbb5be2a0f3cb',
  'tiny-http-ro alone mcp-abap://guide/tool/ListFunctionGroupIncludes':
    'dc0f31c3c3975d2507a016eca4e0833da8574aa19b312e84fb0aab5fc77ac504',
  'tiny-http-ro alone mcp-abap://guide/tool/ListFunctionModules':
    '326fe104216deef260f3e4312d3bb978ad762a9c5d876feafbe0dad1995a5e2f',
  'tiny-http-ro alone mcp-abap://guide/tool/GetBehaviorDefinition':
    'cbf189c70065a28c5ba72e14b60e3e39105b2e1d7e012d20d1dcb78e6f1e74c0',
  'tiny-http-ro alone mcp-abap://guide/tool/GetBehaviorImplementation':
    '85a9205eccda07e8bd4518ced588d020d8a03d76d4f6d980d391128002570304',
  'tiny-http-ro alone mcp-abap://guide/tool/GetClass':
    '9a6235d2a1233361212100100c5076f425a1c47813f2e93a53c26f3b66f36014',
  'tiny-http-ro alone mcp-abap://guide/tool/GetLocalDefinitions':
    '5e93423ab0e3ee9690f08e8950a0a51838af0069a36b27236ee011d4b8a4513b',
  'tiny-http-ro alone mcp-abap://guide/tool/GetLocalTypes':
    '0a4638c0939c2ea9edb17c000b1955249b146914e77fed0a22edc55e0c597ade',
  'tiny-http-ro alone mcp-abap://guide/tool/GetLocalMacros':
    '3e819809a6a75f0e54e37801db969fc9641bf10cbf0ce350433f94f947f1ebfa',
  'tiny-http-ro alone mcp-abap://guide/tool/GetLocalTestClass':
    '293ce03ec60e0ad48412a62ad066f8dcd3627f439f11ba8bf460e1b35f271aa5',
  'tiny-http-ro alone mcp-abap://guide/tool/GetDataElement':
    '71b786c44d609f2dad79f3ff5da2a0fb20dca13c245a1ae19a260c912a9b39e1',
  'tiny-http-ro alone mcp-abap://guide/tool/GetDdl':
    '265850b037d4a7d6d9885d076ea5ce06944f36c4692471c9acbc889fd0d1407d',
  'tiny-http-ro alone mcp-abap://guide/tool/GetDomain':
    'b1a8f3cf957598cde10a7572ec5195bdfaef081d5cbfb51109ee56483fcac66d',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTableSettings':
    '1f6f9eea317c2ddc1f418e1f166f707446b1e42fa2b30cbf5671b899f47fa87a',
  'tiny-http-ro alone mcp-abap://guide/tool/GetDdicFields':
    'b8d758d02929f08d2d12c68bc134a158aa3d9aeb5c63a0ee033b9fb627ed2020',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTableType':
    'f70280ae26d8952f91dc1a409d188b02bae7fad56b49a5848bb194707f6f7801',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTextElements':
    'a9dc83b450195f4e04949d7857e5e8b97ce05b1f4d161a2517a279b1731af6e0',
  'tiny-http-ro alone mcp-abap://guide/tool/GetFunctionGroup':
    'd8978b3b9129bddd1a5a45a62ae0db7a6007fbdca03fc6b136b29558a64ee784',
  'tiny-http-ro alone mcp-abap://guide/tool/GetFunctionInclude':
    '55cb82c3446caa8ddf895cbfa547867ad9c415658a934e310ffaee9d288cafff',
  'tiny-http-ro alone mcp-abap://guide/tool/GetFunctionModule':
    'dca7913afb5869e1ac8f8a586cb9da92164b3e3ab963c4a9c9ba90a4fcc06177',
  'tiny-http-ro alone mcp-abap://guide/tool/GetInterface':
    '8a0d1e1553186db41b75f97160442993e5cc523965ecf1a882439c15c9e0c3e0',
  'tiny-http-ro alone mcp-abap://guide/tool/GetMessageClass':
    'c00044f288e909630fac4c6c398f8d18df15ac415275be68c849ee46e7eb2a0e',
  'tiny-http-ro alone mcp-abap://guide/tool/GetMessageClassMessage':
    'b2115a9ff5a6a8894c5874e9bb6c2ecdae9076ecd64497ca7d78076ed5579210',
  'tiny-http-ro alone mcp-abap://guide/tool/GetMetadataExtension':
    '96017fc9e0fd6abcd226bd4e7d8f7a4a57ade85d3345e6551e4b1f1e075a584b',
  'tiny-http-ro alone mcp-abap://guide/tool/GetPackage':
    '2d70ffc884225f5e663951dc56073d1742fd15ef53a2d0d724174ca46e79397c',
  'tiny-http-ro alone mcp-abap://guide/tool/GetProgram':
    'b8832061b53cfa6b5c16ca9151c9383486e11752b9f1694c8551509ed611b444',
  'tiny-http-ro alone mcp-abap://guide/tool/GetServiceBinding':
    '006975d18a499434c7e5a1aff57e88fd08531d263a49050f15b8f4562fb249a0',
  'tiny-http-ro alone mcp-abap://guide/tool/GetServiceDefinition':
    '9cb3bcab2cc42e20409aae00370504d7fda541a2e9083a76d5492096375aa859',
  'tiny-http-ro alone mcp-abap://guide/tool/GetStructure':
    '0befdb0c57cd7ff45a35d248a6fb584f35a20ab539cc4c93615fbcfcc2b1a40c',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTable':
    'fb20868fd3b3ad2ff3c3790085b9c196a42d3efc39be0e5f6cceeca877f54def',
  'tiny-http-ro alone mcp-abap://guide/tool/GetUnitTestResult':
    '29b5139da8e17e972411d50dfd0cb056cd181e5df595098958588c74fdb76023',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckBehaviorDefinition':
    'd69cfefaf5db8abeacf81066a95afc67761767b8c9102cf8dccc607e1eb4d80f',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckClass':
    '78e62622ea1a12783d2bd02c78168578b2b0ad92871eecec6cd615fe6770080c',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckDataElement':
    'cdada196ec869e4487dc01f0a26bcf1c8927383990dcb00b275069501c146751',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckDdl':
    '742317d77c4661e160b7c7dce21a2866db0b37a64a6fa38c4a321b05ff0300f4',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckMetadataExtension':
    'd079def726598dfb73a5629188e539800ab3dec01fe681a40dbfa509487dc5ef',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckDomain':
    'df3e431f23747dc8782bad0484bcd5c698a0ef56eeda754f64b301b22ee96ef7',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckFunctionGroup':
    '848fb3ef13f275daad5b17d0ef54efc7bc1fda0a28518deecc0c257438967d26',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckFunctionModule':
    '95dcad39f958d42f04145dfc3eec655eafaa79b891eb8bff51c460f6f5bf6d30',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckInterface':
    'ff38956ca85dfc587c161e00b0e86c398fbe854290b816b1a4329d9100eadbd5',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckPackage':
    'fdd5740ba15bdea97beaef761aeb1203149c295bce16500b03e11f5c675ee580',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckProgram':
    'df9e42d8a61bc9dab858cd59b8db935abbfd36c8fcc226f58069b7ddb22ce037',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckStructure':
    '8b3b0ac695991ecff9061e4133a61fb220a3c2641a7bc1ee473fcbf72392edbf',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckTable':
    'a453f243d45ef07ff0e6c4ede82b13b8657745d7c5a775cc6db224ef88064237',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckTableType':
    '203d72779d71062ad60ca8949de3a1a24dd79f8db1367630437a2fb43fcd37ca',
  'tiny-http-ro alone mcp-abap://guide/tool/ListServiceBindingTypes':
    '7970bacfbd2ea3da076c1c536d013425447681ee0dd55a89818e5996c039c1b1',
  'tiny-http-ro alone mcp-abap://guide/tool/ValidateServiceBinding':
    'b36a1775baac3eaab4950fb73216b1eb39f0c20819c36eaef04a154a9ef356be',
  'tiny-http-ro alone mcp-abap://guide/tool/GetClassVersions':
    'de34d0db2e8747fa272cbc4666633d8f05524e1573d6f08baf34ffc7b307c801',
  'tiny-http-ro alone mcp-abap://guide/tool/GetClassVersionSource':
    '2f82ba91f8e9df7467171fca91b1d36a686e018603dfa6d4c26836d5a4bad911',
  'tiny-http-ro alone mcp-abap://guide/tool/GetClassVersionDiff':
    'c6b13755bde527a0cc95555c15f8331a28e4e71a5a7a6c46b860990989a6c9da',
  'tiny-http-ro alone mcp-abap://guide/tool/GetProgramVersions':
    '0570750f76a76287ca66b4b65cda2bc9398e90e0511552a1f0e2017731210247',
  'tiny-http-ro alone mcp-abap://guide/tool/GetProgramVersionSource':
    'cbb73759cab4b625cc58ea22b08191dfd03489c94f9aae785d0a6fecc23839e5',
  'tiny-http-ro alone mcp-abap://guide/tool/GetProgramVersionDiff':
    '3827ce68b8bf69c0899bceea93de52c0f71f4e40b618411647f90b516f5b6753',
  'tiny-http-ro alone mcp-abap://guide/tool/GetInterfaceVersions':
    '736b2c3f5e085fcdf674d8d26b26870f40acc5b40375706d015a3fb26c86c90e',
  'tiny-http-ro alone mcp-abap://guide/tool/GetInterfaceVersionSource':
    '0b3020ee19ff3a1e91f13a9ff0522c3f9387c71c46d759b8649a3dd6e68a6469',
  'tiny-http-ro alone mcp-abap://guide/tool/GetInterfaceVersionDiff':
    '2c8b714e2825c64cd444957d4007b4f9d88211974be6c1b95c3636a6986edeea',
  'tiny-http-ro alone mcp-abap://guide/tool/GetFunctionModuleVersions':
    'f20e422244cca37e7e61c7508d1734dd270a6f618d2ac6febf4e162fbe97568f',
  'tiny-http-ro alone mcp-abap://guide/tool/GetFunctionModuleVersionSource':
    'd4ee4cf1e7d407e09e3bce2b83db3e8817ef99f3bcccfa9a5a6a37560b6765e8',
  'tiny-http-ro alone mcp-abap://guide/tool/GetFunctionModuleVersionDiff':
    '97defb2cd1fd44b822a2f051790279723c85f5d5e445130e7511c42b64705fc0',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTableVersions':
    '54014316564afb45258badf6fcf683d3f3337d8747bd55bcb5ac1a89555a4226',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTableVersionSource':
    '89b756174e312efecc34d2bfa09a85d8d1dfd0cc6e73148f0ed681ae02035f23',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTableVersionDiff':
    '9d31b57165f51a37949767bbfa57c2c13a3cddfffa4e3533ef494894401e21ad',
  'tiny-http-ro alone mcp-abap://guide/tool/GetStructureVersions':
    'b77a4624000552714f26dbb50d4fd87ad63cb7aa5082c6e4a6696dcf7af2476b',
  'tiny-http-ro alone mcp-abap://guide/tool/GetStructureVersionSource':
    'd5db9b588e92124a83182e1e5b2fab9ed8f5a16445d915e48589236af05113c0',
  'tiny-http-ro alone mcp-abap://guide/tool/GetStructureVersionDiff':
    '2edf488141ba97d4eb2377810b5c9e9a8bc68f912a1d619f6341a262e5f8664a',
  'tiny-http-ro alone mcp-abap://guide/tool/GetDdlVersions':
    '77110a47e7c32036cc745adc0a3c90999edb3bfc08e933d65f6bb341ec025e8e',
  'tiny-http-ro alone mcp-abap://guide/tool/GetDdlVersionSource':
    '33e0bb70c0d624ae46c33214405f1f191cee52eeeda14e1215cc7a9699e774d4',
  'tiny-http-ro alone mcp-abap://guide/tool/GetDdlVersionDiff':
    '43b7cecf6fac40d9382d06c41de583e3e3e884660e754a7daeff99df9f15df23',
  'tiny-http-ro alone mcp-abap://guide/tool/GetBehaviorDefinitionVersions':
    '9f19c992ccdb35a2af440735f3d97cd07f621b74c05cd885991bf5667c1eadbb',
  'tiny-http-ro alone mcp-abap://guide/tool/GetBehaviorDefinitionVersionSource':
    '04c719dba2b663cd8d0ce8fdae515ad9d16b5d02297a5a15f0f5344533a803c7',
  'tiny-http-ro alone mcp-abap://guide/tool/GetBehaviorDefinitionVersionDiff':
    '8c90b8ab7297cc3896b6dfba054834d21909c72164ea5aeaf5e70e9c1e2299d4',
  'tiny-http-ro alone mcp-abap://guide/tool/GetMetadataExtensionVersions':
    'eaa6a61033e7cc8be8e64673e17a31f7808abf2bbecf576eeed2e27bea6f0b6b',
  'tiny-http-ro alone mcp-abap://guide/tool/GetMetadataExtensionVersionSource':
    'bc15f7c3345f0d9b382579348dad65beaf20fcdc7e3cd10e7c8eadf098c07c2f',
  'tiny-http-ro alone mcp-abap://guide/tool/GetMetadataExtensionVersionDiff':
    '78832a2e640e630cfc337e6892d3657843a10204f626a9f071aa606eb27f254d',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTypeGroupVersions':
    '00758c1c9b6b49c57e238278dcd16c099c013ac2016782c48cb32b75d19245cc',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTypeGroupVersionSource':
    '5c6e283c90326f8da29351cbd168dd75bb469fb2d28e10fa4474fd8223b19f38',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTypeGroupVersionDiff':
    'bcf460213550de968088af42d3e255c1e498919cc113c05aae56cae1469f78de',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTableTypeVersions':
    '1429a9e2e14493f25b142d94ce68d29f91df0d0ab19815749620b17c9a8e91e0',
  'tiny-http-ro alone mcp-abap://guide/tool/MemorySnapshotList':
    '0251cb79c268da127990a606c6812de8f2cef60f2ed7e91845d91469c05bd7e1',
  'tiny-http-ro alone mcp-abap://guide/tool/MemorySnapshotGet':
    '84257a6a38382e3fc5f624a049e242c802dbcbe7de74ca54171f8f216396fa6c',
  'tiny-http-ro alone mcp-abap://guide/tool/MemorySnapshotDelta':
    'dba27dcca8f983e0bb1d8fb756caa04453aeab315bbf819d2aab719979d64305',
  'tiny-http-ro alone mcp-abap://guide/tool/GetServiceBindingPreviewUrl':
    '6ee04e106331c6bfe4ff69a76399db537d482e3ce8596f78f0c460e895ece81a',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTypeInfo':
    '6a767a5d44f29b1ed77ceade5d0ec788b250e0e872d3454ea20c697c3ad7ddc2',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTransaction':
    'ee54efad786e439d0863af00a30b1d37854524085990473875af290fc55d280a',
  'tiny-http-ro alone mcp-abap://guide/tool/RuntimeListProfilerTraceFiles':
    'f06bc46731fdd74318bea63995ac31569db945686e65ceb42f3fa10de1b877a4',
  'tiny-http-ro alone mcp-abap://guide/tool/RuntimeGetProfilerTraceData':
    '9b21bacad885bd16185a0d9586c04ac14e3e998dfa5d4fbdf5be0d3f5b4b3a81',
  'tiny-http-ro alone mcp-abap://guide/tool/RuntimeGetDumpById':
    '501d16a896db79e5d8771959936789e18bce571ac4a00ad9ecc09f964bd45b3b',
  'tiny-http-ro alone mcp-abap://guide/tool/RunATC':
    '81967feaa10a66036e3a284d3b51677a0dd769cb971a0b53f5c04d97a73427bf',
  'tiny-http-ro alone mcp-abap://guide/tool/GetATCRunStatus':
    'b8025ae648fb8859ed6f8f466630c99f12d18694797703a6ca6a7ebcc0c6086b',
  'tiny-http-ro alone mcp-abap://guide/tool/GetATCFindings':
    'dce3eb9066286ba952f7618ad9c3a086dc30beb2bf73b44e5c1abc22d0f26f0c',
  'tiny-http-ro alone mcp-abap://guide/tool/ListATCResults':
    'c2c10c420f2cf5af9956c858efd33960e6d29c064fb6336ef097c4c31fff6405',
  'tiny-http-ro alone mcp-abap://guide/tool/GetATCResult':
    '942675dcf4c632a552ac8501ccdf30dc45fa3f298b1759d0daf47e1c5836c657',
  'tiny-http-ro alone mcp-abap://guide/tool/RuntimeAnalyzeProfilerTrace':
    '7ff05862b4066c83605c63723edde1c970fc196db42b92f53c7ab9a1d59b9f44',
  'tiny-http-ro alone mcp-abap://guide/tool/RuntimeListFeeds':
    'c1114a511a039f262814ca6d992638bb377d34ee074367af650d475b7ed44270',
  'tiny-http-ro alone mcp-abap://guide/tool/GetAbapKeywordDocumentation':
    'f8f06e809b0074c29cceeecf247bd452381fce4acde10c00bf6052249f77d87e',
  'tiny-http-ro alone mcp-abap://guide/tool/RuntimeListSystemMessages':
    'a0a23920de409125be481d186326cdeedb3547ce44926b6363126a342439534f',
  'tiny-http-ro alone mcp-abap://guide/tool/RuntimeGetGatewayErrorLog':
    'fefc92b5bda6535b7e4aa0b95d44960da75e96c8804a0273692e22d720489086',
  'tiny-http-ro alone mcp-abap://guide/tool/GetWhereUsed':
    '8e6d0d35184d5db98fa1ee4c24921f1a8d8d843d9ed8037e182335ad7a892a89',
  'tiny-http-ro alone mcp-abap://guide/tool/GetObjectInfo':
    'b80841ab3176a376fbf1438a8ca93894e171302dbfb765226f6d360ac7ceeb72',
  'tiny-http-ro alone mcp-abap://guide/tool/GetInactiveObjects':
    'de0e1150995fa60bcc695dba56067f26944e0f89074179e13d137b974b03dfc1',
  'tiny-http-ro alone mcp-abap://guide/tool/GetAdtTypes':
    '7aa8e48599af6de13d25510ff61996e7c750772728ff69b89c736723433cfea5',
  'tiny-http-ro alone mcp-abap://guide/tool/GetObjectStructure':
    'd0d72582af65d8be9495ee594a62ea9ea03faafbc872189637e29b7fefcff23e',
  'tiny-http-ro alone mcp-abap://guide/tool/GetObjectOutline':
    '0da415097e95c5e0b5dd5b6db85697109e84a6d35098d0d2cdc8967cea6b9b8a',
  'tiny-http-ro alone mcp-abap://guide/tool/GetSourcePart':
    '33264477dbabe47af60812a8a5fdf4d34a5a387c63db600272830261c9a1f3f1',
  'tiny-http-ro alone mcp-abap://guide/tool/GetObjectNodeFromCache':
    'd25cdc3ed7c9d55d948260b1f7f62a365b4d1603f3f03a0fb92cfa4e2f594a81',
  'tiny-http-ro alone mcp-abap://guide/tool/DescribeByList':
    '4c165b9f0c1dc9d492353173bcd26cc8eea7c7c7c6a188825db7840d1b1f9905',
  'tiny-http-ro alone mcp-abap://guide/tool/GetPackageTree':
    'f31f7a085321fa057b3cf311bd59ebda35ece20e911adf9e2d9af993743dd2e3',
  'tiny-http-ro alone mcp-abap://guide/tool/GetTableContents':
    '0e1e2759118eb97459ee894cb64bfacabfa501c3d19739bd090963334e39f6aa',
  'tiny-http-ro alone mcp-abap://guide/tool/GetSqlQuery':
    '2a7f90ed183c635a522b42314ccb9da811834c20bbf152f1f4c39f8eb534059f',
  'tiny-http-ro alone mcp-abap://guide/tool/SearchObject':
    '71d4de518513933be41590a6da67311032acd6709fb3ee80246ccfde5133bf3e',
  'tiny-http-ro alone mcp-abap://guide/tool/SearchSource':
    '2516fce6fd47f26d130cf98ec86bb15500610c601cf854106f21e0b23cb2e0e2',
  'tiny-http-ro alone mcp-abap://guide/tool/GetObjectsList':
    'de7806c6d1eb311861685205cad4893a67603478c99672accbd552de92477514',
  'tiny-http-ro alone mcp-abap://guide/tool/GetObjectsByType':
    'de4f783e1bb85936eb214e907823a9e4cd5bced1cd9ada9e5819e9d2f49ea105',
  'tiny-http-ro alone mcp-abap://guide/tool/ListAbapGitRepos':
    'd06fae8029056ded9f95ae155b52d6b765c26772df5701d380275eff8db29c2e',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckAbapGitExternalRepo':
    '81b0c076e0b6b6c6b23cbcf675c79c9541d044814a0e71b20eb013ee2a91f26d',
  'tiny-http-ro alone mcp-abap://guide/tool/GetAbapGitStaging':
    '17642d24fdac4570fcc77d3f89cfad255c0966c1c6bea95c60ce86493f320042',
  'tiny-http-ro alone mcp-abap://guide/tool/CheckAbapGitRepo':
    '3fa8556c0560e86ad1dc76e08a68c7c175a407918f41a683be7ab69dd7e31339',
  'tiny-http-ro alone mcp-abap://guide/tool/GetAbapGitFile':
    '19fafa7ac4d2db80ba8df39761b8db36b5c866361fb799068d69939d3a91ed6a',
};
