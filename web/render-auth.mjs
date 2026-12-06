const input=document.getElementById('invite-code');
if(input&&location.hash.startsWith('#invite=')){
  const invite=location.hash.slice('#invite='.length);
  if(/^[a-f0-9-]{36}\.[a-f0-9-]{72}$/i.test(invite))input.value=invite;
  history.replaceState(null,'',location.pathname);
}
