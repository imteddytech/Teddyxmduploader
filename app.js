(() => {
  const $ = id => document.getElementById(id);
  const state = { token: "", user: null, repos: [], branches: [], staged: new Map(), archives: [], remotePaths: new Set(), busy: false };
  const api = "https://api.github.com";
  const headers = () => ({ "Accept":"application/vnd.github+json", "Authorization":`Bearer ${state.token}`, "X-GitHub-Api-Version":"2022-11-28" });
  const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const bytes = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n/1024).toFixed(1)} KB` : `${(n/1048576).toFixed(2)} MB`;
  function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove("show"),2800);}
  async function waitForRateLimit(url, options, retryNumber, retryAfterHeader) {
    const waitSeconds = 60;
    for (let remaining = waitSeconds; remaining > 0; remaining--) {
      const label = `GitHub rate limit reached — retrying in ${remaining}s (attempt ${retryNumber})`;
      if ($("progressWrap") && !$("progressWrap").hidden) setProgress(0, label);
      else status(label);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  async function request(url, options={}) {
    let retryNumber = 0;
    while (true) {
      const res = await fetch(url,{...options,headers:{...headers(),...(options.headers||{})}});
      const data = await res.json().catch(()=>({}));
      if(res.ok) return data;
      const message = String(data.message || "");
      const remaining = res.headers.get("X-RateLimit-Remaining");
      const rateLimited = res.status === 429 ||
        (res.status === 403 && (remaining === "0" || /rate limit|secondary rate|abuse detection/i.test(message)));
      if (rateLimited) {
        retryNumber++;
        await waitForRateLimit(url, options, retryNumber, res.headers.get("Retry-After"));
        continue;
      }
      const error = new Error(message || `GitHub API error (${res.status})`);
      error.status = res.status;
      throw error;
    }
  }
  function status(text, connected=false){$("connectionStatus").innerHTML=`<span class="status-dot"></span><span>${escapeHtml(text)}</span>`;$("connectionStatus").classList.toggle("connected",connected);}
  function setBusy(v){state.busy=v;$("publishBtn").disabled=v || !canPublish();$("connectBtn").disabled=v;}
  function canPublish(){return !!(state.user && $("repo").value && $("branch").value && selectedFiles().length && !state.busy);}
  function updatePublish(){const n=selectedFiles().length;$("publishBtn").disabled=!canPublish();$("publishSummary").textContent=state.user ? `${n} selected file${n===1?"":"s"} ready for ${$("repo").value || "your repository"} / ${$("branch").value || "branch"}.` : "Connect GitHub, choose a repository and stage ZIP files to continue.";updateDeployLinks();}
  function updateDeployLinks(){
    const full=$("repo").value, branch=$("branch").value;
    const links={heroku:$("deployHeroku"),vercel:$("deployVercel"),railway:$("deployRailway"),render:$("deployRender")};
    if(!full){
      Object.values(links).forEach(a=>{a.setAttribute("aria-disabled","true");a.href="#";});
      $("deployHint").textContent="Connect GitHub and select a repository to enable deployment shortcuts.";
      return;
    }
    const [owner,name]=full.split("/");
    const repoUrl=`https://github.com/${owner}/${name}`;
    // Provider import URLs accept a GitHub tree URL to target a non-default branch.
    const branchUrl=branch?`${repoUrl}/tree/${branch.split("/").map(encodeURIComponent).join("/")}`:repoUrl;
    links.heroku.href=`https://www.heroku.com/deploy?template=${encodeURIComponent(branchUrl)}`;
    links.vercel.href=`https://vercel.com/new/clone?repository-url=${encodeURIComponent(branchUrl)}&project-name=${encodeURIComponent(name)}`;
    // Railway's supported GitHub flow is selected interactively after opening New Project.
    links.railway.href="https://railway.com/new";
    links.render.href=`https://render.com/deploy?repo=${encodeURIComponent(branchUrl)}`;
    Object.values(links).forEach(a=>a.setAttribute("aria-disabled","false"));
    $("deployHint").textContent=`Selected: ${full}${branch?` · branch ${branch}`:""}. Heroku, Vercel and Render receive the repository/branch link; on Railway, choose this repository after connecting GitHub.`;
  }
  function selectedFiles(){return [...state.staged.values()].filter(x=>x.selected);}
  function updateStats(){
    const files=[...state.staged.values()];$("fileCount").textContent=files.length;$("selectedCount").textContent=files.filter(x=>x.selected).length;
    $("sizeCount").textContent=bytes(files.reduce((a,x)=>a+x.size,0));$("emptyState").hidden=files.length>0;updatePublish();
  }
  function makeTree(paths){
    const root={dirs:new Map(),files:[]};
    for(const item of paths){const parts=item.path.split("/");let node=root;parts.slice(0,-1).forEach(p=>{if(!node.dirs.has(p))node.dirs.set(p,{dirs:new Map(),files:[]});node=node.dirs.get(p);});node.files.push(item);}
    return root;
  }
  function renderTree(){
    const filter=$("filterInput").value.toLowerCase();
    const entries=[...state.staged.values()].filter(x=>!filter||x.path.toLowerCase().includes(filter));
    const tree=makeTree(entries);
    function render(node,depth=0,parentPath=""){
      let out="";
      for(const [name,child] of [...node.dirs.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
        const folderPath=parentPath?`${parentPath}/${name}`:name;
        const allFiles=[];const gather=n=>{allFiles.push(...n.files);n.dirs.forEach(gather)};gather(child);
        const checked=allFiles.length && allFiles.every(x=>x.selected)?"checked":allFiles.some(x=>x.selected)?"":"";
        out+=`<div class="tree-node"><label class="tree-row folder" style="padding-left:${depth*10+8}px"><input type="checkbox" data-folder="${escapeHtml(folderPath)}" data-prefix="${escapeHtml(folderPath)}" ${checked} ${allFiles.length===0?"disabled":""}><span class="tree-icon">▰</span><span class="tree-name">${escapeHtml(name)}/</span><span class="tree-kind">${allFiles.length} FILES</span></label><div class="tree-children">${render(child,depth+1,folderPath)}</div></div>`;
      }
      for(const f of node.files.sort((a,b)=>a.path.localeCompare(b.path))){
        out+=`<label class="tree-row" style="padding-left:${depth*10+8}px"><input type="checkbox" data-file="${escapeHtml(f.path)}" ${f.selected?"checked":""}><span class="tree-icon">${iconFor(f.path)}</span><span class="tree-name" title="${escapeHtml(f.path)}">${escapeHtml(f.path.split("/").pop())}</span><span class="tree-size">${bytes(f.size)}</span></label>`;
      }
      return out;
    }
    $("fileTree").innerHTML=render(tree);
    $("fileTree").querySelectorAll("[data-file]").forEach(el=>el.addEventListener("change",()=>{const f=state.staged.get(el.dataset.file);if(f)f.selected=el.checked;updateStats();renderTree();}));
    $("fileTree").querySelectorAll("[data-prefix]").forEach(el=>el.addEventListener("change",()=>{const prefix=el.dataset.prefix+"/";for(const f of state.staged.values())if(f.path.startsWith(prefix))f.selected=el.checked;updateStats();renderTree();}));
    updateStats();
  }
  function iconFor(path){const ext=path.split(".").pop().toLowerCase();if(["js","ts","jsx","tsx","py","java","go","php","rb"].includes(ext))return "‹›";if(["json","yml","yaml","toml"].includes(ext))return "{}";if(["png","jpg","jpeg","gif","webp","svg"].includes(ext))return "▧";if(["md","txt"].includes(ext))return "≡";return "·";}
  function normalizeZipPaths(entries, strip){
    const files=entries.filter(x=>!x.dir);
    if(!strip||!files.length)return files;
    const first=files[0].path.split("/")[0];
    const common=files.every(x=>x.path.split("/")[0]===first && x.path.includes("/"));
    if(!common)return files;
    return files.map(x=>({...x,path:x.path.slice(first.length+1)})).filter(x=>x.path);
  }
  async function addArchives(fileList){
    for(const file of fileList){
      if(!file.name.toLowerCase().endsWith(".zip")){toast(`${file.name} is not a ZIP file`);continue;}
      try{
        const zip=await JSZip.loadAsync(file);
        const entries=[];
        for(const [path,obj] of Object.entries(zip.files)){
          if(obj.dir || path.startsWith("__MACOSX/") || path.endsWith("/.DS_Store"))continue;
          const clean=path.replace(/\\/g,"/").replace(/^\/+/,"").split("/").filter(p=>p&&p!=="."&&p!=="..").join("/");
          if(!clean)continue;
          entries.push({path:clean,obj});
        }
        const normalized=normalizeZipPaths(entries, $("stripWrapper").checked);
        let added=0, skipped=0, replaced=0;
        for(const ent of normalized){
          const path=ent.path;
          const blob=await ent.obj.async("blob");
          if(state.staged.has(path)){
            const mode=$("conflictMode").value;
            if(mode==="skip"){skipped++;continue;}
            if(mode==="rename"){
              const parts=path.split("/"),name=parts.pop(),dot=name.lastIndexOf(".");
              const stem=dot>0?name.slice(0,dot):name,ext=dot>0?name.slice(dot):"";
              let n=1,candidate;
              do{candidate=[...parts,`${stem}-incoming-${n++}${ext}`].join("/");}while(state.staged.has(candidate));
              state.staged.set(candidate,{path:candidate,blob,size:blob.size,selected:true,source:file.name});
            }else{
              state.staged.set(path,{path,blob,size:blob.size,selected:true,source:file.name});
              replaced++;
            }
          }else{
            state.staged.set(path,{path,blob,size:blob.size,selected:true,source:file.name});
          }
          added++;
        }
        state.archives.push({name:file.name,size:file.size,added,skipped,replaced});
        renderArchives();renderTree();toast(`${file.name}: ${added} file(s) staged`);
      }catch(e){toast(`Could not read ${file.name}: ${e.message}`);}
    }
  }
  function renderArchives(){
    $("archiveList").innerHTML=state.archives.map((a,i)=>`<div class="archive-item"><span class="zip-glyph">▤</span><span title="${escapeHtml(a.name)}">${escapeHtml(a.name)}</span><small>${a.added} staged · ${bytes(a.size)}</small><button data-remove-archive="${i}" title="Remove archive record">×</button></div>`).join("");
    $("archiveList").querySelectorAll("[data-remove-archive]").forEach(b=>b.addEventListener("click",()=>{state.archives.splice(+b.dataset.removeArchive,1);renderArchives();}));
  }
  async function connect(){
    const token=$("token").value.trim();if(!token){toast("Enter your GitHub token first");return;}
    state.token=token;status("Connecting…");
    try{
      state.user=await request(`${api}/user`);
      status(`Connected as ${state.user.login}`,true);
      const repos=await request(`${api}/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member`);
      state.repos=repos;
      $("repo").innerHTML='<option value="">Choose a repository…</option>'+repos.map(r=>`<option value="${escapeHtml(r.full_name)}" data-default="${escapeHtml(r.default_branch||"main")}">${escapeHtml(r.full_name)}${r.private?" · private":""}</option>`).join("");
      $("repo").disabled=false;
      toast(`Connected to GitHub as ${state.user.login}`);
    }catch(e){state.token="";state.user=null;status("Connection failed");toast(e.message);}
    updatePublish();
  }
  async function loadBranches(){
    const full=$("repo").value;if(!full)return;
    $("branch").disabled=true;$("branch").innerHTML="<option>Loading branches…</option>";
    try{
      const branches=await request(`${api}/repos/${full}/branches?per_page=100`);
      state.branches=branches;
      const def=$("repo").selectedOptions[0]?.dataset.default;
      $("branch").innerHTML=branches.map(b=>`<option value="${escapeHtml(b.name)}" ${b.name===def?"selected":""}>${escapeHtml(b.name)}</option>`).join("");
      $("branch").disabled=false;
      const r=state.repos.find(x=>x.full_name===full);
      $("repoMeta").textContent=`${r?.private?"Private":"Public"} repository · ${r?.description||"No description"} · ${r?.default_branch||""}`;
      await loadRemotePaths();
    }catch(e){$("branch").innerHTML="<option>Could not load branches</option>";toast(e.message);}
    updatePublish();
  }
  async function loadRemotePaths(){
    const full=$("repo").value, branch=$("branch").value;if(!full||!branch)return;
    try{
      const ref=await request(`${api}/repos/${full}/git/ref/heads/${encodeURIComponent(branch).replace(/%2F/g,"/")}`);
      const commit=await request(`${api}/repos/${full}/git/commits/${ref.object.sha}`);
      const tree=await request(`${api}/repos/${full}/git/trees/${commit.tree.sha}?recursive=1`);
      state.remotePaths=new Set((tree.tree||[]).filter(x=>x.type==="blob").map(x=>x.path));
      if(tree.truncated)toast("Repository tree is large; duplicate detection may be incomplete.");
      toast(`Loaded ${state.remotePaths.size} existing file paths`);
    }catch(e){state.remotePaths=new Set();toast(`Could not inspect existing paths: ${e.message}`);}
  }
  function applyRemoteConflict(file){
    if(!state.remotePaths.has(file.path))return file;
    const mode=$("conflictMode").value;
    if(mode==="skip")return null;
    if(mode==="replace")return file;
    const parts=file.path.split("/"),name=parts.pop(),dot=name.lastIndexOf(".");
    const stem=dot>0?name.slice(0,dot):name,ext=dot>0?name.slice(dot):"";
    let n=1,candidate;
    do{candidate=[...parts,`${stem}-incoming-${n++}${ext}`].join("/");}while(state.remotePaths.has(candidate)||state.staged.has(candidate));
    return {...file,path:candidate};
  }
  function setProgress(pct,label){$("progressWrap").hidden=false;$("progressBar").style.width=`${pct}%`;$("progressPercent").textContent=`${pct}%`;$("progressText").textContent=label;}
  async function publish(){
    if(!canPublish())return;
    const full=$("repo").value,branch=$("branch").value,files=selectedFiles();
    const publishFiles=[];let skipped=0;
    for(const f of files){const result=applyRemoteConflict(f);if(result)publishFiles.push(result);else skipped++;}
    if(!publishFiles.length){toast("No new files to publish after conflict rules");return;}
    if(publishFiles.some(f=>f.size>100*1024*1024)){toast("GitHub does not support individual files over 100 MB");return;}
    if(!confirm(`Publish ${publishFiles.length} file(s) to ${full} (${branch})?${skipped?`\n${skipped} existing file(s) will be skipped.`:""}\n\nThis creates a commit on GitHub.`))return;
    setBusy(true);$("resultBox").hidden=true;
    try{
      setProgress(2,"Reading target branch…");
      const ref=await request(`${api}/repos/${full}/git/ref/heads/${encodeURIComponent(branch).replace(/%2F/g,"/")}`);
      const parent=await request(`${api}/repos/${full}/git/commits/${ref.object.sha}`);
      const entries = new Array(publishFiles.length);
      let nextIndex = 0, completed = 0;
      const worker = async () => {
        while (true) {
          const i = nextIndex++;
          if (i >= publishFiles.length) return;
          const f = publishFiles[i];
          setProgress(Math.round(5+(completed/publishFiles.length)*75),`Uploading ${completed+1}/${publishFiles.length}: ${f.path}`);
          const base64 = await blobToBase64(f.blob);
          const blob = await request(`${api}/repos/${full}/git/blobs`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({content:base64,encoding:"base64"})});
          entries[i] = {path:f.path,mode:"100644",type:"blob",sha:blob.sha};
          completed++;
          setProgress(Math.round(5+(completed/publishFiles.length)*75),`Uploaded ${completed}/${publishFiles.length} files`);
        }
      };
      // A small worker pool speeds up large uploads without flooding GitHub's API.
      await Promise.all(Array.from({length:Math.min(3,publishFiles.length)},()=>worker()));
      setProgress(83,"Creating Git tree…");
      const tree=await request(`${api}/repos/${full}/git/trees`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({base_tree:parent.tree.sha,tree:entries})});
      setProgress(90,"Creating commit…");
      const commit=await request(`${api}/repos/${full}/git/commits`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({message:$("commitMessage").value.trim()||"Upload extracted ZIP contents",tree:tree.sha,parents:[ref.object.sha]})});
      setProgress(96,"Updating branch…");
      await request(`${api}/repos/${full}/git/refs/heads/${encodeURIComponent(branch).replace(/%2F/g,"/")}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({sha:commit.sha})});
      setProgress(100,"Published successfully");
      const box=$("resultBox");box.hidden=false;box.className="result-box";box.innerHTML=`<strong>✓ Commit created successfully</strong><br>${publishFiles.length} file(s) committed to <b>${escapeHtml(full)}</b> on <b>${escapeHtml(branch)}</b>. ${skipped} file(s) skipped.${skipped?"":""}<br><a href="${escapeHtml(commit.html_url)}" target="_blank" rel="noopener" style="color:#72e5d0">View GitHub commit ↗</a>`;
      publishFiles.forEach(f=>{state.remotePaths.add(f.path);if(state.staged.has(f.path))state.staged.delete(f.path);});
      renderTree();toast("Your extracted files are now on GitHub");
    }catch(e){$("resultBox").hidden=false;$("resultBox").className="result-box error";$("resultBox").textContent=`Upload failed: ${e.message}. Your staged files are still in this tab; check the repository and try again.`;setProgress(0,"Upload failed");}
    finally{setBusy(false);updatePublish();}
  }
  function blobToBase64(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(",")[1]);r.onerror=reject;r.readAsDataURL(blob);});}

  document.querySelectorAll(".deploy-link").forEach(a=>a.addEventListener("click",e=>{if(a.getAttribute("aria-disabled")==="true"){e.preventDefault();toast("Connect GitHub and select a repository first");}}));
  $("connectBtn").addEventListener("click",connect);
  $("toggleToken").addEventListener("click",()=>{$("token").type=$("token").type==="password"?"text":"password";});
  $("repo").addEventListener("change",loadBranches);
  $("branch").addEventListener("change",async()=>{await loadRemotePaths();updatePublish();});
  $("zipInput").addEventListener("change",e=>{addArchives(e.target.files);e.target.value="";});
  $("stripWrapper").addEventListener("change",()=>toast("Wrapper-folder setting applies to the next ZIP uploads"));
  $("dropzone").addEventListener("dragover",e=>{e.preventDefault();$("dropzone").classList.add("dragover");});
  $("dropzone").addEventListener("dragleave",()=>$("dropzone").classList.remove("dragover"));
  $("dropzone").addEventListener("drop",e=>{e.preventDefault();$("dropzone").classList.remove("dragover");addArchives(e.dataTransfer.files);});
  $("filterInput").addEventListener("input",renderTree);
  $("selectAll").addEventListener("click",()=>{state.staged.forEach(x=>x.selected=true);renderTree();});
  $("clearAll").addEventListener("click",()=>{state.staged.forEach(x=>x.selected=false);renderTree();});
  $("conflictMode").addEventListener("change",()=>toast("Conflict rule updated"));
  $("publishBtn").addEventListener("click",publish);
  window.addEventListener("beforeunload",()=>{state.token="";});
  updateStats();
})();
