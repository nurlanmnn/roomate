// A sheet of paper with a torn lower edge; tooth = [width, depth].
const paper=(x,y,w,h,tooth,fill='#fff')=>{const n=Math.round(w/tooth[0]);let d=`M0 0V${h}`;for(let i=0;i<n;i++)d+=`L${(i+.5)*w/n} ${h+tooth[1]}L${(i+1)*w/n} ${h}`;
return `<svg style="position:absolute;left:${x}px;top:${y}px" width="${w}" height="${h+tooth[1]}"><path d="${d}V0Z" fill="${fill}"/></svg>`}
