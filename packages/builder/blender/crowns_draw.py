"""A small renderer of leaf cards: textured quads with a depth buffer."""
import numpy as np

def quads(c,share=1.,grow=1.):
    c=c[:int(len(c)*share)];p,d,n,s=c[:,:3],c[:,3:6],c[:,6:9],c[:,9:]*grow;r=np.cross(d,n)*s/2;u=d*s
    return np.stack([p-r,p+r,p+r+u,p-r+u],1)
def raster(Q,uv,extra,M,W,H,tex,depth,out=None):
    """Q: n,4,3 corners; M: point -> x px, y px, depth, w."""
    for k in np.arange(len(Q)):
        q=M(Q[k])
        if (q[:,3]<.05).any():continue
        x,y,w=q[:,0],q[:,1],q[:,3]
        x0,x1,y0,y1=max(0,int(x.min())),min(W,int(x.max())+2),max(0,int(y.min())),min(H,int(y.max())+2)
        if x0>=x1 or y0>=y1:continue
        # homography from the picture's corners to the card
        A=[]
        for (X,Y),(a,b) in zip(q[:,:2],[(0,1),(1,1),(1,0),(0,0)]):A+= [[X,Y,1,0,0,0,-a*X,-a*Y,a],[0,0,0,X,Y,1,-b*X,-b*Y,b]]
        A=np.array(A)
        try:h=np.linalg.solve(A[:,:8],A[:,8])
        except np.linalg.LinAlgError:continue
        X,Y=np.meshgrid(np.arange(x0,x1)+.5,np.arange(y0,y1)+.5);z=h[6]*X+h[7]*Y+1
        a,b=(h[0]*X+h[1]*Y+h[2])/z,(h[3]*X+h[4]*Y+h[5])/z
        ok=(a>0)&(a<1)&(b>0)&(b<1)
        if not ok.any():continue
        L=max(0,min(len(tex)-1,int(np.log2(max(1,256*max(np.ptp(a[ok])/max(1,x1-x0),np.ptp(b[ok])/max(1,y1-y0)))))));T=tex[L];N=T.shape[0]
        cu,cv=uv[k];tx=T[np.clip(((cv+b)*N/2).astype(int),0,N-1),np.clip(((cu+a)*N/2).astype(int),0,N-1)]
        ok&=tx[...,3]>.5
        # depth is linear in 1/w over a plane; near enough to take the card's mean here
        d=(1-a)*(1-b)*q[3,2]+a*(1-b)*q[2,2]+(1-a)*b*q[0,2]+a*b*q[1,2]
        s=depth[y0:y1,x0:x1];win=ok&(d<s);s[win]=d[win]
        if out is not None:
            o=out[y0:y1,x0:x1];o[win]=np.concatenate([tx[win][:,:3],np.full((win.sum(),1),k)],1)
def mips(t):
    m=[t]
    while m[-1].shape[0]>8:a=m[-1];m.append(a.reshape(a.shape[0]//2,2,-1,2,4).mean((1,3)))
    return m
