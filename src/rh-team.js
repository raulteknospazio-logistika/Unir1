// R31.17: director-only directory. Data and authorization enforced by RPCs.
export function createRhTeam({client,profile,escape: h,toast,money}) {
  const el=()=>document.getElementById('rhTeamBody');
  const by=id=>document.getElementById(id);
  const allowed=()=>profile().type==='director';
  const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const roles={director:'Dirección',manager:'Gerente',seller:'Vendedor',coordinator:'Coordinación',marketing:'Marketing'};
  let rows=[],candidates=[],metrics=[],request=0,busy=false,loaded=false,metricError='',candidateError='',month='';
  const currentMonth=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit'}).format(new Date());
  const badge=(t,cls='')=>'<span class="rh17-badge '+cls+'">'+h(t)+'</span>';
  function reset(){request++;busy=false;loaded=false;rows=[];candidates=[];metrics=[];metricError='';candidateError='';month='';if(el())el().textContent='';if(by('rhTeamDialog')?.open)by('rhTeamDialog').close();if(by('rhTeamDetail'))by('rhTeamDetail').textContent='';for(const id of ['rhTeamSearch','rhTeamBranch','rhTeamStatus'])if(by(id))by(id).value='';if(by('rhTeamMonth'))by('rhTeamMonth').value='';}
  async function load(){
    if(!allowed()||!el())return;
    const id=++request; const actor=profile().userId;busy=true;loaded=false;rows=[];candidates=[];metrics=[];el().textContent='Consultando el directorio de Recursos Humanos…';
    month=by('rhTeamMonth').value||currentMonth();by('rhTeamMonth').value=month;
    const valid=()=>id===request&&allowed()&&profile().userId===actor;
    try{
      const result=await client.rpc('crm_rh_team_v1');
      if(!valid())return;if(result.error)throw result.error;rows=result.data||[];
      const [c,m]=await Promise.all([client.rpc('crm_rh_candidates_r3117'),client.rpc('crm_rh_metrics_r3117',{p_month:month+'-01'})]);
      if(!valid())return;candidateError=c.error?.message||'';metricError=m.error?.message||'';candidates=c.data||[];metrics=m.data||[];loaded=true;
      const select=by('rhTeamBranch'),old=select.value;
      const bs=[...new Set(rows.map(x=>x.sucursal))].sort((a,b)=>a.localeCompare(b,'es'));
      select.innerHTML='<option value="">Todos los departamentos</option>'+bs.map(b=>'<option value="'+h(b)+'">'+h(b)+'</option>').join('');select.value=bs.includes(old)?old:'';
      render();
    }catch(e){if(valid())el().innerHTML='<p class="rh17-error">No se pudo consultar RH: '+h(e.message||e)+'</p><p>Verifica los SQL de los pasos 6 y R31.17 en Supabase del CRM.</p>';}finally{if(valid())busy=false;}
  }
  function render(){
    if(!allowed()||!loaded||!el())return;
    const present=rows.filter(x=>x.presente_en_origen),active=present.filter(x=>x.activo),linked=rows.filter(x=>x.usuario_crm),withAccess=present.filter(x=>x.usuario_crm&&x.acceso_crm_activo);
    const search=norm(by('rhTeamSearch').value),branch=by('rhTeamBranch').value,status=by('rhTeamStatus').value;
    const list=rows.filter(x=>(!branch||x.sucursal===branch)&&(!search||norm([x.nombre,x.puesto,x.sucursal,x.nombre_crm,x.sucursal_crm].join(' ')).includes(search))&&(!status||(status==='active'&&x.activo&&x.presente_en_origen)||(status==='inactive'&&(!x.activo||!x.presente_en_origen))||(status==='linked'&&x.usuario_crm)||(status==='unlinked'&&!x.usuario_crm))).sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
    const card=(label,v)=>'<div class="panel rh17-kpi"><small>'+h(label)+'</small><b>'+h(v)+'</b></div>';
    const last=present.map(x=>x.recibido_at).filter(Boolean).sort().at(-1);
    let out='<div class="rh17-kpis">'+card('Personal recibido',present.length)+card('Activos en RH',active.length)+card('Vinculados',linked.length)+card('Con perfil CRM activo',withAccess.length)+'</div><div class="rh17-info">Fuente: última sincronización desde RH · '+(last?h(new Date(last).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})):'Sin fecha')+' · '+list.length+' de '+rows.length+' registros. Los perfiles CRM sin vínculo se administran por separado.</div>';
    if(candidateError)out+='<p class="rh17-error">Coincidencias no disponibles: '+h(candidateError)+'</p>';
    if(metricError)out+='<p class="rh17-error">Productividad no disponible: '+h(metricError)+'</p>';
    out+='<div class="table-panel"><div class="table-scroll"><table class="rh17-table"><thead><tr><th>COLABORADOR</th><th>DEPARTAMENTO RH</th><th>ESTADO RH</th><th>CUENTA CRM</th><th>ROL / SUCURSAL CRM</th><th>ACCIONES</th></tr></thead><tbody>';
    for(const r of list){const c=candidates.find(x=>x.rh_id===r.rh_id);const access=r.usuario_crm?badge(r.acceso_crm_activo?'Perfil activo':'Perfil inactivo',r.acceso_crm_activo?'good':'warn'):badge('Sin vínculo');
      out+='<tr><td><strong>'+h(r.nombre)+'</strong><small>'+h(r.puesto||'Puesto no registrado en RH')+'</small></td><td>'+h(r.sucursal)+'</td><td>'+badge(!r.presente_en_origen?'Ausente de origen':r.activo?'Activo':'Inactivo',r.activo&&r.presente_en_origen?'good':'warn')+'</td><td>'+access+(r.usuario_crm?'<small>'+h(r.nombre_crm||'Perfil no disponible')+'</small>':c?'<small>'+h(c.nombre_crm)+'</small>':'')+'</td><td>'+h(roles[r.rol_crm||c?.rol_crm]||r.rol_crm||c?.rol_crm||'—')+'<small>'+h(r.sucursal_crm||c?.sucursal_crm||'—')+'</small>'+(c?.sucursal_distinta?badge('Sucursal distinta','warn'):'')+'</td><td><div class="rh17-actions">'+(r.usuario_crm?'<button type="button" class="btn btn-outline" data-rh17-metrics="'+h(r.rh_id)+'">Productividad</button><button type="button" class="btn btn-outline" data-rh17-unlink="'+h(r.rh_id)+'">Desvincular</button>':c?'<button type="button" class="btn btn-primary" data-rh17-link="'+h(r.rh_id)+'">Vincular</button>':'<small>Sin coincidencia única</small>')+'</div></td></tr>';}
    out+='</tbody></table>'+(list.length?'':'<p class="rh17-info">No hay colaboradores con esos filtros.</p>')+'</div></div><p class="rh17-info">Vincular no crea cuentas ni cambia permisos, sucursales, contraseñas u oportunidades. El estado laboral tampoco modifica automáticamente el acceso al CRM.</p>';el().innerHTML=out;
  }
  function showMetrics(r){const m=metrics.find(x=>x.usuario_crm===r.usuario_crm);if(!m||metricError){toast('Productividad no disponible. Actualiza la consulta.');return;}
    const won=Number(m.ganadas),lost=Number(m.perdidas),recorded=Number(m.ventas_registradas),sum=Number(m.importe_registrado),goal=m.meta==null?null:Number(m.meta);
    const stat=(label,value)=>'<div><small>'+h(label)+'</small><b>'+h(value)+'</b></div>';
    by('rhTeamDetail').innerHTML='<div class="rh17-detail-head"><div><h2>'+h(r.nombre)+'</h2><p>'+h(month)+' · Responsable comercial actual</p></div><button type="button" class="btn btn-outline" data-rh17-close>Cerrar ×</button></div><div class="rh17-detail-grid">'+stat('Prospectos del mes',m.prospectos)+stat('Oportunidades abiertas (actuales)',m.abiertas)+stat('Ganadas y pagadas',won)+stat('Perdidas del mes',lost)+stat('Conversión de resultados',won+lost?Math.round(won/(won+lost)*100)+'%':'Sin resultados')+stat('Ventas registradas',money(sum))+stat('Meta individual',goal==null?'Sin meta':money(goal))+stat('Cumplimiento',goal>0&&recorded===won?Math.round(sum/goal*100)+'%':'No disponible')+'</div><p>Importes reales capturados en R24: '+h(recorded)+' de '+h(won)+' ventas pagadas. '+(recorded<won?'Importe parcial: faltan capturas.':'')+' No incluye ventas fuera del CRM. Atribución al responsable actual, no al histórico.</p>';by('rhTeamDialog').showModal();
  }
  async function action(e){const b=e.target.closest('[data-rh17-link],[data-rh17-unlink],[data-rh17-metrics],[data-rh17-close]');if(!b)return;if(b.hasAttribute('data-rh17-close')){by('rhTeamDialog').close();return;}if(!allowed()||busy||!loaded)return;
    const r=rows.find(x=>x.rh_id===(b.dataset.rh17Link||b.dataset.rh17Unlink||b.dataset.rh17Metrics));if(!r)return;if(b.dataset.rh17Metrics){showMetrics(r);return;}
    const c=candidates.find(x=>x.rh_id===r.rh_id),link=b.hasAttribute('data-rh17-link');if(link&&!c)return;
    const msg=link?'Confirma que '+r.nombre+' (RH: '+r.sucursal+') es la misma persona que '+c.nombre_crm+' (CRM: '+(c.sucursal_crm||'Global')+'). '+(c.sucursal_distinta?'Las sucursales son distintas. Se conservarán ambas. ':'')+'No cambiarán sus permisos ni su historial.':'¿Desvincular a '+r.nombre+'? No se eliminará la cuenta ni sus oportunidades.';
    if(!window.confirm(msg))return;busy=true;b.disabled=true;const actor=profile().userId;
    try{const res=await client.rpc(link?'crm_rh_link_r3117':'crm_rh_unlink_r3117',link?{p_rh_id:r.rh_id,p_user_id:c.usuario_crm,p_confirm_branch:!!c.sucursal_distinta}:{p_rh_id:r.rh_id,p_user_id:r.usuario_crm});if(!allowed()||profile().userId!==actor)return;if(res.error)throw res.error;toast(link?'Vínculo registrado':'Vínculo retirado');await load();}catch(err){if(allowed()&&profile().userId===actor)toast(err.message||'No se pudo guardar el vínculo');}finally{if(allowed()&&profile().userId===actor){busy=false;b.disabled=false;}}
  }
  function init(){for(const id of ['rhTeamSearch','rhTeamBranch','rhTeamStatus'])by(id).addEventListener(id==='rhTeamSearch'?'input':'change',render);by('rhTeamMonth').addEventListener('change',load);by('rhTeamRefresh').addEventListener('click',load);by('page-rhteam').addEventListener('click',action);by('rhTeamDialog').addEventListener('click',action);}
  return {init,load,reset};
}
