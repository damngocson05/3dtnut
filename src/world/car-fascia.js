// Draw the model-specific trim once. Clear pixels expose the curved painted panel.
export function fasciaCell(id,brand,front) {
  return front ? [10+id%3*680,1038+Math.floor(id/3)*336,660,310]
    : [10+brand*680,818,660,188];
}

export function drawFascias(c) {
  const dark='#091017', steel='#b9c5ce', light='#ecfaff';
  const line=(path,fill,stroke,width=1)=>{
    const p=new Path2D(path);
    if(fill){ c.fillStyle=fill;c.fill(p); }
    if(stroke){ c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p); }
    return p;
  };
  function gradient(y,end,...colors) {
    const g=c.createLinearGradient(0,y,0,end);
    colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s));
    return g;
  }
  function mirror(draw) {
    c.save();
    draw();
    c.scale(-1,1);
    draw();
    c.restore();
  }
  function grille(path, style, border=steel, size=4) {
    c.save();
    const p=line(path,gradient(30,300,'#131b26','#040609','#242d35'),border,size);
    c.clip(p);
    if(style==='spindle') {
      for(let x=-210;x<=210;x+=11) {
        line('M'+x+' 10 Q'+(x*.27)+' 116 '+(x*1.24)+' 310',null,'#7a828a',3);
      }
    } else if(style==='mesh') {
      for(let j=0;j<24;j++) for(let i=-15;i<=15;i++) {
        const x=i*17+j%2*8.5,y=j*14;
        line('M'+(x-7)+' '+y+'l7 5 7 -5 -7 2Z','#727b81');
      }
    } else {
      for(let y=12;y<310;y+=11) {
        c.fillStyle='#35414a';c.fillRect(-320,y,640,2);
      }
    }
    c.restore();
  }
  function lamp(cx,cy,r) {
    const g=c.createRadialGradient(cx,cy,0,cx,cy,r);
    g.addColorStop(0,light);g.addColorStop(.45,'#b7d3e5');g.addColorStop(.78,'#354658');g.addColorStop(1,'#0d1721');
    c.fillStyle=g;c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.fill();
  }
  function emblem(brand,y,r){
    c.save();
    c.beginPath();
    c.arc(0,y,r,0,Math.PI*2);
    c.clip();
    c.drawImage(c.canvas,1046+brand*290,668,128,128,-r,y-r,2*r,2*r);
    c.restore();
  }
  function start(cell) {
    const [x,y,w,h]=cell;
    c.save();
    c.translate(x+w/2,y);
    c.scale(1,h/310);
    c.beginPath();c.rect(-330,0,660,310);c.clip();
    c.lineJoin='round';c.lineCap='round';
  }
  for(let id=0;id<9;id++){
    start(fasciaCell(id,0,true));
    const lens=gradient(25,118,'#0b1420','#52697b','#101924');
    if(id<=4) {
      const deep=id===2, compact=id<2;
      const intake=deep ? 'M-230 282L-158 185H158L230 282Z'
        : id===4 ? 'M-288 297L-251 236L-166 221H166L251 236L288 297Z'
        : 'M-205 292L-160 208Q-150 196 -126 196H126Q150 196 160 208L205 292Z';
      grille(intake,'bars',dark,9);
      mirror(()=>{
        const wing = id===4 ? 'M0 77L54 37L330 30' :
          deep ? 'M0 86L52 37L208 29L330 14' : 'M0 86L56 39Q162 43 330 20';
        line(wing,null,dark,id===4?39:23);
        line(wing,null,id===0?steel:light,7);
        line('M0 94L28 36L62 26L36 46L0 111Z',steel,dark,2);
        if(compact||deep) {
          const housing=deep?'M196 106L297 70L292 255L240 223Z':
            id===1?'M205 111L288 79L302 217L207 176Z':'M172 107L271 72L292 144L198 145Z';
          line(housing,gradient(85,200,'#394451','#0b101c','#171d22'),dark,6);
          lamp(248,122,23);lamp(277,114,12);
          line('M226 151L285 145',null,steel,4);
          if(id!==0)line('M242 174L286 178',null,light,5);
        } else {
          line('M149 48L306 26L291 88L212 103L162 85Z',lens,dark,5);
          for(const x of [194,232,266]) lamp(x,69-(x-194)*.18,13);
          line('M172 49L305 27',null,light,6);
          line('M202 262L288 198L311 281L190 287Z',dark);
          line('M195 257L278 248',null,steel,6);
        }
      });
      line('M-270 295L-139 300H139L270 295',null,steel,6);
    } else if(id<=6) {
      const suv=id===6;
      grille(suv?'M-163 53Q-152 20 -116 23H116Q152 20 163 53L140 152Q117 179 0 178Q-117 179 -140 152Z':
        'M-159 55L-121 24H121L159 55L123 151Q0 180 -123 151Z',suv?'mesh':'bars');
      line('M-150 86Q0 104 150 86',null,steel,13);
      line('M-150 81Q0 99 150 81',null,light,3);
      emblem(1,95,40);
      grille('M-199 283L-145 219H145L199 283Z','bars',dark);
      mirror(()=>{
        line('M158 55L236 26L307 23L285 93L185 102Z',lens,dark,5);
        lamp(207,70,23);lamp(256,59,20);
        line('M170 60L238 35L297 33L280 78',null,light,7);
        grille('M208 237Q222 170 274 161L309 250L299 266L213 261Z','bars',dark);
        line('M18 286L176 282L219 265L300 272',null,steel,suv?11:4);
      });
    } else {
      const rx=id===7;
      grille(rx?'M-125 45L-112 87L-216 284Q0 300 216 284L112 87L125 45Z':
        'M-174 28H174L119 91L211 284Q0 303 -211 284L-119 91Z',rx?'mesh':'spindle',rx?dark:steel,6);
      emblem(2,93,33);
      mirror(()=>{
        line('M129 89L187 36L309 17L258 95L164 105Z',lens,dark,4);
        for(const x of [185,219,253]) lamp(x,69-(x-185)*.17,14);
        line('M147 72L171 96L292 38',null,light,7);
        line('M218 264L282 141L304 240L271 227Z',dark);
        line('M214 267L285 137',null,steel,5);
      });
    }
    c.restore();
  }
  for(let b=0;b<3;b++){
    start(fasciaCell(0,b,false));
    mirror(()=>{
      const blade=b===0?'M0 96L49 41L282 39L329 31':b===1?'M110 89L208 42L318 41L287 100L163 111Z':'M0 71L160 61L324 28L257 95L170 97Z';
      line(blade,b===0?null:'#8b0614',dark,b===0?31:8);
      line(blade,null,'#ff2433',b===0?9:6);
      if(b!==0)line('M166 83L254 58L301 55',null,'#ff6976',7);
      line('M194 239L282 225',null,'#8a0e1a',11);
      line('M-1 301L179 295L308 251L329 315H-1Z',dark);
      if(b!==0)line('M175 285L264 265L254 294L172 299Z',dark,steel,4);
    });
    if(b===0)mirror(()=>line('M0 97L25 43L48 40L34 51L0 114Z',steel,dark,2));
    else if(b===1)emblem(b,76,29);
    c.fillStyle='#7e888f';c.font='bold 17px Arial';
    c.fillText(['V I N F A S T','','L E X U S'][b],0,135);
    c.restore();
  }
}
