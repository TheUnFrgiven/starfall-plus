using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;

public static class DeckArtSplit
{
    static int Hash(int x, int y)
    {
        unchecked { int n=x*374761393+y*668265263; n=(n^(n>>13))*1274126177; return (n^(n>>16))&0x7fffffff; }
    }
    static float Noise(float x,float y)
    {
        int ix=(int)Math.Floor(x),iy=(int)Math.Floor(y); float fx=x-ix,fy=y-iy;
        fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy);
        float a=Hash(ix,iy)/(float)int.MaxValue,b=Hash(ix+1,iy)/(float)int.MaxValue;
        float c=Hash(ix,iy+1)/(float)int.MaxValue,d=Hash(ix+1,iy+1)/(float)int.MaxValue;
        return (a+(b-a)*fx)*(1-fy)+(c+(d-c)*fx)*fy;
    }

    static bool IsSpace(Color c)
    {
        int hi = Math.Max(c.R, Math.Max(c.G, c.B)), lo = Math.Min(c.R, Math.Min(c.G, c.B));
        bool blue = c.B > c.R * 1.19 && c.B > c.G * 1.18 && c.B - c.G > 12;
        bool purple = c.R > c.G * 1.42 && c.B > c.G * 1.32 && c.R > c.B * .72 && c.B > c.R * .64;
        return hi - lo > 24 && (blue || purple);
    }

    static void Fill(Graphics g, Brush b, int x, int y, int w, int h)
    {
        g.FillRectangle(b, x, y, w, h);
    }

    static void Bridge(Graphics g, bool vertical, bool farSide, int cross)
    {
        int margin = 240, end = 38;
        int lo = farSide ? margin + (vertical ? 992 : 1385) : end;
        int hi = farSide ? margin * 2 + (vertical ? 992 : 1585) - end : margin + 20;
        int low = Math.Min(lo, hi), high = Math.Max(lo, hi), half = 58;
        int floorLow = farSide ? low : low + 48, floorHigh = farSide ? high - 48 : high;
        using (var hull = new SolidBrush(Color.FromArgb(255, 43, 58, 68)))
        using (var plate = new SolidBrush(Color.FromArgb(255, 150, 164, 173)))
        using (var plateAlt = new SolidBrush(Color.FromArgb(255, 177, 188, 195)))
        using (var rail = new SolidBrush(Color.FromArgb(255, 93, 112, 124)))
        using (var light = new SolidBrush(Color.FromArgb(255, 220, 226, 228)))
        using (var orange = new SolidBrush(Color.FromArgb(255, 255, 124, 49)))
        using (var amber = new SolidBrush(Color.FromArgb(255, 255, 184, 80)))
        using (var seam = new Pen(Color.FromArgb(255, 75, 91, 101), 2))
        {
            if (!vertical)
            {
                using(var breakShape=new GraphicsPath()) {
                    if(!farSide) breakShape.AddPolygon(new[]{
                        new Point(floorLow+30,cross-half),new Point(high,cross-half),new Point(high,cross+half),
                        new Point(floorLow+10,cross+half),new Point(floorLow+28,cross+33),new Point(floorLow,cross+15),
                        new Point(floorLow+18,cross-2),new Point(floorLow+2,cross-24),new Point(floorLow+30,cross-40)});
                    else breakShape.AddPolygon(new[]{
                        new Point(floorLow,cross-half),new Point(floorHigh-28,cross-half),new Point(floorHigh-10,cross-35),
                        new Point(floorHigh-34,cross-15),new Point(floorHigh-8,cross+2),new Point(floorHigh-27,cross+23),
                        new Point(floorHigh-3,cross+41),new Point(floorHigh-17,cross+half),new Point(floorLow,cross+half)});
                    g.SetClip(breakShape);
                Fill(g, hull, floorLow, cross-half, floorHigh-floorLow, half*2);
                // Broken, pixel-stepped guard rails: short plates with gaps instead of smooth vector strips.
                for(int p=floorLow+4,n=0;p<floorHigh-4;p+=32,n++) {
                    int w=Math.Min(n%3==1?20:24,floorHigh-4-p);
                    Fill(g,rail,p,cross-half,w,10); Fill(g,light,p,cross-half,w,3);
                    Fill(g,rail,p,cross+half-10,w,10); Fill(g,light,p,cross+half-3,w,3);
                }
                for(int p=floorLow+8,n=0;p<floorHigh-8;p+=27,n++) {
                    int y0=cross-half+14,y1=cross+half-14,w=Math.Min(n%3==1?15:19,floorHigh-6-p);
                    int offset=n%2==0?0:4;
                    Fill(g,rail,p-2,y0-2,w+4,y1-y0+4);
                    Fill(g,n%2==0?plate:plateAlt,p+offset,y0+offset/2,w,y1-y0-offset);
                    Fill(g,light,p+offset+2,y0+offset/2+2,Math.Max(2,w/2),3);
                    Fill(g,seam.Brush,p+offset+w-4,y0+offset/2+5,3,Math.Max(3,y1-y0-14));
                    if(n%2==0) Fill(g,orange,p+offset+3,cross-4,6,4);
                    Fill(g,light,p+offset+5,cross+15,3,3);
                }
                int tip=farSide?high-83:78;
                Fill(g,plate,tip-12,cross-49,18,16); Fill(g,plateAlt,tip-3,cross-28,20,18);
                Fill(g,plate,tip-20,cross+6,21,17); Fill(g,rail,tip-9,cross-half-2,26,8);
                Fill(g,rail,tip-17,cross+half-6,32,8); Fill(g,orange,tip,cross-40,5,8); Fill(g,amber,tip+3,cross+31,5,8);
                    g.ResetClip();
                }
            }
            else
            {
                using(var breakShape=new GraphicsPath()) {
                    if(!farSide) breakShape.AddPolygon(new[]{
                        new Point(cross-half,floorLow+30),new Point(cross-half,floorHigh),new Point(cross+half,floorHigh),
                        new Point(cross+half,floorLow+10),new Point(cross+31,floorLow+28),new Point(cross+15,floorLow),
                        new Point(cross-2,floorLow+18),new Point(cross-24,floorLow+2),new Point(cross-40,floorLow+30)});
                    else breakShape.AddPolygon(new[]{
                        new Point(cross-half,floorLow),new Point(cross+half,floorLow),new Point(cross+half,floorHigh-17),
                        new Point(cross+40,floorHigh-3),new Point(cross+20,floorHigh-25),new Point(cross,floorHigh-8),
                        new Point(cross-18,floorHigh-30),new Point(cross-35,floorHigh-7),new Point(cross-half,floorHigh-20)});
                    g.SetClip(breakShape);
                Fill(g,hull,cross-half,floorLow,half*2,floorHigh-floorLow);
                for(int p=floorLow+4,n=0;p<floorHigh-4;p+=32,n++) {
                    int h=Math.Min(n%3==1?20:24,floorHigh-4-p);
                    Fill(g,rail,cross-half,p,10,h); Fill(g,light,cross-half,p,3,h);
                    Fill(g,rail,cross+half-10,p,10,h); Fill(g,light,cross+half-3,p,3,h);
                }
                for(int p=floorLow+8,n=0;p<floorHigh-8;p+=27,n++) {
                    int x0=cross-half+14,x1=cross+half-14,h=Math.Min(n%3==1?15:19,floorHigh-6-p);
                    int offset=n%2==0?0:4;
                    Fill(g,rail,x0-2,p-2,x1-x0+4,h+4);
                    Fill(g,n%2==0?plate:plateAlt,x0+offset,p+offset/2,x1-x0-offset,h-offset);
                    Fill(g,light,x0+offset+2,p+offset/2+2,3,Math.Max(2,h/2));
                    Fill(g,seam.Brush,cross+5,p+offset/2+5,Math.Max(3,x1-x0-14),3);
                    if(n%2==0) Fill(g,orange,cross-4,p+offset+3,4,6);
                    Fill(g,light,cross+15,p+offset+5,3,3);
                }
                int tip=farSide?high-83:78;
                Fill(g,plate,cross-49,tip-12,16,18); Fill(g,plateAlt,cross-28,tip-3,18,20);
                Fill(g,plate,cross+6,tip-20,17,21); Fill(g,rail,cross-half-2,tip-9,8,26);
                Fill(g,rail,cross+half-6,tip-17,8,32); Fill(g,orange,cross-40,tip,8,5); Fill(g,amber,cross+31,tip+3,8,5);
                    g.ResetClip();
                }
            }
        }
    }

    public static void Run(string sourcePath, string destinationPath)
    {
        const int margin=240;
        using(var src=new Bitmap(sourcePath)) {
            int w=src.Width,h=src.Height,n=w*h; int[] pixels=new int[n];
            var bd=src.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
            Marshal.Copy(bd.Scan0,pixels,0,n); src.UnlockBits(bd);
            bool[] clear=new bool[n]; int[] queue=new int[n]; int head=0,tail=0;
            Action<int> seed=i=>{if(!clear[i]&&IsSpace(Color.FromArgb(pixels[i]))){clear[i]=true;queue[tail++]=i;}};
            for(int x=0;x<w;x++){seed(x);seed((h-1)*w+x);}
            for(int y=1;y<h-1;y++){seed(y*w);seed(y*w+w-1);}
            while(head<tail) {
                int i=queue[head++],x=i%w,y=i/w;
                if(x>0&&!clear[i-1]&&IsSpace(Color.FromArgb(pixels[i-1]))){clear[i-1]=true;queue[tail++]=i-1;}
                if(x<w-1&&!clear[i+1]&&IsSpace(Color.FromArgb(pixels[i+1]))){clear[i+1]=true;queue[tail++]=i+1;}
                if(y>0&&!clear[i-w]&&IsSpace(Color.FromArgb(pixels[i-w]))){clear[i-w]=true;queue[tail++]=i-w;}
                if(y<h-1&&!clear[i+w]&&IsSpace(Color.FromArgb(pixels[i+w]))){clear[i+w]=true;queue[tail++]=i+w;}
            }
            int spacePixels = tail;
            // This attached-looking mineral clump is outside the right bridge and belongs in space.
            for(int y=380;y<600;y++) for(int x=1450;x<w;x++) clear[y*w+x]=true;
            // Floating rocks and isolated stars belong to the separate space layer.
            bool[] seen=new bool[n];
            for(int i=0;i<n;i++) if(!clear[i]&&!seen[i]&&((uint)pixels[i]>>24)>24) {
                head=tail=0;queue[tail++]=i;seen[i]=true;
                while(head<tail) {
                    int j=queue[head++],x=j%w,y=j/w;
                    if(x>0&&!clear[j-1]&&!seen[j-1]&&((uint)pixels[j-1]>>24)>24){seen[j-1]=true;queue[tail++]=j-1;}
                    if(x<w-1&&!clear[j+1]&&!seen[j+1]&&((uint)pixels[j+1]>>24)>24){seen[j+1]=true;queue[tail++]=j+1;}
                    if(y>0&&!clear[j-w]&&!seen[j-w]&&((uint)pixels[j-w]>>24)>24){seen[j-w]=true;queue[tail++]=j-w;}
                    if(y<h-1&&!clear[j+w]&&!seen[j+w]&&((uint)pixels[j+w]>>24)>24){seen[j+w]=true;queue[tail++]=j+w;}
                }
                if(tail<35000) for(int j=0;j<tail;j++) clear[queue[j]]=true;
            }
            for(int i=0;i<n;i++)if(clear[i])pixels[i]&=0x00ffffff;
            using(var clean=new Bitmap(w,h,PixelFormat.Format32bppArgb)) {
                var cd=clean.LockBits(new Rectangle(0,0,w,h),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
                Marshal.Copy(pixels,0,cd.Scan0,n); clean.UnlockBits(cd);
                using(var output=new Bitmap(w+margin*2,h+margin*2,PixelFormat.Format32bppArgb))
                using(var g=Graphics.FromImage(output)) {
                    g.Clear(Color.Transparent); g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
                    g.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.Half; g.DrawImage(clean,margin,margin,w,h);
                    Bridge(g,false,false,margin+440); Bridge(g,false,true,margin+440);
                    Bridge(g,true,false,margin+792); Bridge(g,true,true,margin+792);
                    output.Save(destinationPath,ImageFormat.Png);
                }
            }
            Console.WriteLine("Separated space. Cleared "+spacePixels+" space pixels; map is "+(w+margin*2)+"x"+(h+margin*2)+".");
        }
    }

    public static void GenerateSpace(string path)
    {
        const int w=1280,h=720;
        using(var b=new Bitmap(w,h,PixelFormat.Format32bppArgb)) {
            for(int y=0;y<h;y+=2) for(int x=0;x<w;x+=2) {
                float broad=Noise(x*.0017f+11,y*.0021f+7);
                float mid=Noise(x*.0047f+71,y*.0051f+19);
                float fine=Noise(x*.012f+31,y*.014f+83);
                float n=broad*.56f+mid*.31f+fine*.13f;
                float neb=Math.Max(0,(n-.43f)*2.1f);
                float cyan=Math.Max(0,(Noise(x*.0025f+233,y*.0028f+91)-.62f)*2.4f);
                float purple=Math.Max(0,(Noise(x*.002f+401,y*.002f+177)-.56f)*2f);
                int r=(int)Math.Min(255,5+neb*30+purple*54);
                int g=(int)Math.Min(255,12+neb*48+cyan*42);
                int bl=(int)Math.Min(255,34+neb*104+cyan*62+purple*72);
                Color c=Color.FromArgb(255,r,g,bl);
                b.SetPixel(x,y,c); b.SetPixel(x+1,y,c); b.SetPixel(x,y+1,c); b.SetPixel(x+1,y+1,c);
            }
            var rnd=new Random(71027);
            using(var g=Graphics.FromImage(b)) {
                for(int i=0;i<580;i++) {
                    int x=rnd.Next(w),y=rnd.Next(h),size=i%17==0?3:2;
                    Color c=i%13==0?Color.FromArgb(255,255,158,92):
                        i%5==0?Color.FromArgb(255,117,231,245):Color.FromArgb(255,206,228,255);
                    using(var brush=new SolidBrush(c))g.FillRectangle(brush,x,y,size,size);
                    if(i%71==0){using(var brush=new SolidBrush(Color.FromArgb(120,c))) {g.FillRectangle(brush,x-4,y+1,10,1);g.FillRectangle(brush,x+1,y-4,1,10);}}
                }
            }
            b.Save(path,ImageFormat.Png);
        }
    }
}
