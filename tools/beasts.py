# Sculpts the desert animals from soft capsules and writes public/models/beasts.bin
# Run with any python that has numpy:  python3 tools/beasts.py
import numpy as np, struct, json, os
def H(h): return np.array([(int(h[i:i+2],16)/255)**2.2 for i in (1,3,5)])
def mirror(L): return [x for s in (-1,1) for x in [dict(p,a=(p['a'][0]*s,)+p['a'][1:],b=(p['b'][0]*s,)+p['b'][1:],leg=(p['leg']+(1 if s>0 else 0)) if p.get('leg') else 0) for p in L]]
def C(a,b,r1,r2,col,leg=0,seg=0,flat=1.0,k=None,sway=0): return dict(a=a,b=b,r=(r1,r2),col=H(col),leg=leg,seg=seg,flat=flat,k=k,sway=sway)
def dist(P,p):
    a=np.array(p['a'],float);b=np.array(p['b'],float);d=b-a;t=np.clip(((P-a)@d)/max(d@d,1e-9),0,1);q=P-a-t[...,None]*d
    if p['flat']!=1: q=q*np.array([1,1,p['flat']])
    return (np.linalg.norm(q,axis=-1)-(p['r'][0]+(p['r'][1]-p['r'][0])*t))/(p['flat']**.5 if p['flat']!=1 else 1)
def field(P,prims,K):
    f=None
    for p in prims:
        d=dist(P,p);k=p['k'] or K
        if f is None: f=d
        else:
            h=np.clip(.5+.5*(f-d)/k,0,1);f=f*(1-h)+d*h-k*h*(1-h)
    return f
def nets(prims,K,res):
    lo=np.min([np.minimum(p['a'],p['b'])-max(p['r'])*1.3 for p in prims],0)-res*2;hi=np.max([np.maximum(p['a'],p['b'])+max(p['r'])*1.3 for p in prims],0)+res*2
    n=np.ceil((hi-lo)/res).astype(int)+1;ax=[lo[i]+np.arange(n[i])*res for i in range(3)];F=np.empty(n)
    for i in range(n[0]): F[i]=field(np.stack(np.meshgrid([ax[0][i]],ax[1],ax[2],indexing='ij'),-1)[0],prims,K)
    S=F<0;acc=np.zeros(tuple(n-1)+(3,));cnt=np.zeros(tuple(n-1))
    cor=[(i,j,k) for i in(0,1) for j in(0,1) for k in(0,1)]
    G=lambda A,c:A[c[0]:n[0]-1+c[0],c[1]:n[1]-1+c[1],c[2]:n[2]-1+c[2]]
    for a in cor:
        for ax_ in range(3):
            if a[ax_]: continue
            b=list(a);b[ax_]=1;fa,fb=G(F,a),G(F,b);m=(fa<0)!=(fb<0);t=np.where(m,fa/np.where(m,fa-fb,1),0);pt=np.zeros(3)+a;v=np.broadcast_to(pt,m.shape+(3,)).copy();v[...,ax_]=t;acc+=v*m[...,None];cnt+=m
    idx=-np.ones(tuple(n-1),int);act=cnt>0;idx[act]=np.arange(act.sum());V=lo+(np.argwhere(act)+acc[act]/cnt[act][:,None])*res;T=[]
    for a in range(3):
        u,v=(a+1)%3,(a+2)%3;sl=[slice(None)]*3;sl[a]=slice(0,-1);s2=list(sl);s2[a]=slice(1,None);E=S[tuple(sl)]!=S[tuple(s2)]
        for c in np.argwhere(E):
            if c[u]==0 or c[v]==0 or c[u]>=n[u]-1 or c[v]>=n[v]-1: continue
            du=np.eye(3,dtype=int)[u];dv=np.eye(3,dtype=int)[v];q=[idx[tuple(c-du-dv)],idx[tuple(c-dv)],idx[tuple(c)],idx[tuple(c-du)]]
            if not S[tuple(c)]: q=q[::-1]
            T+=[q[0],q[1],q[2],q[0],q[2],q[3]]
    e=res*.4;N=np.stack([field(V+np.eye(3)[i]*e,prims,K)-field(V-np.eye(3)[i]*e,prims,K) for i in range(3)],-1);N/=np.linalg.norm(N,axis=1)[:,None]+1e-9
    V-=N*field(V,prims,K)[:,None]*.8
    return V,N,np.array(T,np.uint32)
def beast(name,prims,K,res,hip,knee,scale,belly):
    V,N,T=nets(prims,K,res);D=np.stack([dist(V,p) for p in prims],-1);w=np.exp(-(D-D.min(1,keepdims=True))/(K*.35));w/=w.sum(1,keepdims=True)
    for i,p in enumerate(prims):
        if p['k'] and p['k']<.005 or p['k']==.01 and name=='strider': m=D[:,i]<res*.35;w[m]=0;w[m,i]=1 # eyes and nose keep a clean edge
    col=w@np.stack([p['col'] for p in prims]);under=np.clip(-N[:,1]*1.2-.1,0,1)*(w@np.array([0 if p['leg'] else 1. for p in prims]));col=col*(1-under[:,None]*.8)+H(belly)*under[:,None]*.8
    leg=np.array([p['leg'] for p in prims]);w1=np.zeros(len(V));w2=np.zeros(len(V));ids=np.zeros(len(V))
    for l in range(1,5):
        a=w@(leg==l);m=a>w1*0+np.maximum(w1,.001);ids[m]=l;w1[m]=a[m];b=w@np.array([1. if p['leg']==l and p['seg'] else 0 for p in prims]);w2[m]=b[m]
    sway=w@np.array([p['sway'] for p in prims],float)
    print(name,len(V),len(T)//3,V.min(0).round(2),V.max(0).round(2))
    return dict(name=name,n=len(V),t=len(T),hip=hip,knee=knee,scale=scale),np.concatenate([V,N,col,np.stack([ids,w1,w2,sway],-1)],1).astype('<f4').tobytes()+T.astype('<u4').tobytes()
sand,pale,dark,tan='#a8845f','#cdbb9f','#120b08','#7d5b3c'
fox=[C((0,.47,-.24),(0,.475,.16),.098,.105,sand),C((0,.45,.17),(0,.46,.2),.112,.108,sand),C((0,.50,.22),(0,.67,.35),.082,.062,sand),C((0,.70,.375),(0,.705,.40),.080,.076,sand),C((0,.68,.42),(0,.650,.545),.046,.017,pale),
 C((0,.655,.555),(0,.656,.557),.014,.013,dark,k=.004),C((0,.47,-.30),(0,.42,-.46),.040,.070,sand,sway=.3),C((0,.42,-.46),(0,.34,-.66),.072,.036,sand,sway=.8),C((0,.34,-.66),(0,.315,-.73),.034,.014,dark,sway=1)]+mirror([
 C((.050,.745,.365),(.105,.875,.345),.046,.052,sand,flat=2.6,k=.02),C((.105,.875,.345),(.148,.985,.335),.048,.010,tan,flat=2.6,k=.02),C((.041,.714,.452),(.042,.714,.453),.0125,.0125,dark,k=.002),
 C((.062,.42,.165),(.068,.25,.155),.052,.030,sand,1,0),C((.068,.25,.155),(.068,.045,.165),.028,.019,sand,1,1),C((.068,.028,.165),(.068,.024,.205),.024,.020,pale,1,1),
 C((.066,.44,-.23),(.076,.28,-.165),.070,.040,sand,3,0),C((.076,.28,-.165),(.074,.165,-.300),.036,.021,sand,3,1),C((.074,.165,-.300),(.074,.040,-.265),.020,.018,sand,3,1),C((.074,.027,-.265),(.074,.024,-.220),.023,.019,pale,3,1)])
hop=[C((0,.165,-.05),(0,.205,.055),.082,.070,sand),C((0,.262,.105),(0,.268,.120),.056,.052,sand),C((0,.255,.14),(0,.243,.190),.034,.014,pale),C((0,.244,.198),(0,.244,.199),.008,.008,dark,k=.003),
 C((0,.135,-.12),(0,.075,-.24),.014,.009,tan,sway=.4),C((0,.075,-.24),(0,.14,-.38),.009,.008,tan,sway=.8),C((0,.14,-.38),(0,.215,-.455),.018,.024,dark,sway=1),C((0,.215,-.455),(0,.25,-.48),.022,.006,pale,sway=1)]+mirror([
 C((.026,.305,.095),(.060,.400,.070),.022,.029,sand,flat=2.4,k=.01),C((.060,.400,.070),(.082,.485,.050),.027,.007,tan,flat=2.4,k=.01),C((.038,.276,.138),(.039,.276,.139),.0125,.0125,dark,k=.002),
 C((.035,.185,.095),(.030,.150,.125),.016,.010,sand,1,0),C((.030,.150,.125),(.026,.135,.150),.009,.007,pale,1,1),
 C((.050,.150,-.045),(.066,.115,.055),.046,.026,sand,3,0),C((.066,.115,.055),(.066,.070,-.075),.020,.012,sand,3,1),C((.066,.070,-.075),(.066,.014,.005),.011,.010,pale,3,1),C((.066,.014,.005),(.066,.012,.075),.013,.010,pale,3,1)])
hide,shell='#8f7660','#5d4a3c'
big=[C((0,6.45,-1.55),(0,6.75,1.25),1.0,1.02,hide),C((0,7.25,-.9),(0,7.35,.5),.95,.85,shell),C((0,7.7,-1.0),(0,8.05,-1.35),.40,.10,shell,k=.25),C((0,7.95,-.1),(0,8.4,-.4),.42,.10,shell,k=.25),C((0,7.75,.8),(0,8.15,.6),.36,.09,shell,k=.25),
 C((0,6.85,1.7),(0,8.0,2.9),.62,.36,hide),C((0,8.0,2.9),(0,8.95,3.9),.36,.30,hide),C((0,8.95,3.95),(0,8.80,4.55),.38,.30,hide),C((0,8.80,4.55),(0,8.38,5.35),.28,.15,shell),
 C((0,6.4,-2.4),(0,5.2,-3.1),.34,.12,hide,sway=.4),C((0,5.2,-3.1),(0,3.9,-3.2),.11,.05,hide,sway=1),C((0,3.9,-3.2),(0,3.5,-3.2),.13,.03,dark,sway=1)]+mirror([
 C((.24,9.15,3.85),(.62,9.55,3.35),.12,.04,shell,k=.08),C((.26,8.98,4.42),(.265,8.98,4.43),.055,.055,dark,k=.01),C((.12,8.5,4.9),(.16,7.75,4.75),.05,.018,hide,sway=.8,k=.08),
 C((.62,6.35,1.25),(.82,3.45,1.55),.46,.20,hide,1,0),C((.82,3.45,1.55),(.82,3.40,1.56),.25,.25,shell,1,1),C((.82,3.4,1.55),(.82,.30,1.30),.17,.12,hide,1,1),C((.82,.14,1.30),(.82,.12,1.42),.27,.24,shell,1,1),
 C((.62,6.15,-1.55),(.82,3.55,-1.25),.52,.21,hide,3,0),C((.82,3.55,-1.25),(.82,3.50,-1.26),.25,.25,shell,3,1),C((.82,3.5,-1.25),(.82,.30,-1.75),.17,.12,hide,3,1),C((.82,.14,-1.72),(.82,.12,-1.6),.27,.24,shell,3,1)])
out=[beast('fox',fox,.045,.0145,[[.42,.165],[.42,-.22]],[[.25,.155],[.28,-.165]],1.25,pale),beast('hopper',hop,.022,.0092,[[.185,.095],[.15,-.045]],[[.15,.125],[.115,.055]],1.7,pale),beast('strider',big,.42,.105,[[6.35,1.25],[6.15,-1.5]],[[3.45,1.55],[3.55,-1.25]],1.0,'#a89078')]
head=json.dumps([o[0] for o in out]).encode();head+=b' '*(-len(head)%4)
p=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','public','models','beasts.bin');open(p,'wb').write(struct.pack('<I',len(head))+head+b''.join(o[1] for o in out));print(os.path.getsize(p))
