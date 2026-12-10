#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <pthread.h>
static const uint64_t RC[24]={0x0000000000000001ULL,0x0000000000008082ULL,0x800000000000808aULL,0x8000000080008000ULL,0x000000000000808bULL,0x0000000080000001ULL,0x8000000080008081ULL,0x8000000000008009ULL,0x000000000000008aULL,0x0000000000000088ULL,0x0000000080008009ULL,0x000000008000000aULL,0x000000008000808bULL,0x800000000000008bULL,0x8000000000008089ULL,0x8000000000008003ULL,0x8000000000008002ULL,0x8000000000000080ULL,0x000000000000800aULL,0x800000008000000aULL,0x8000000080008081ULL,0x8000000000008080ULL,0x0000000080000001ULL,0x8000000080008008ULL};
static const int rotc[24]={1,3,6,10,15,21,28,36,45,55,2,14,27,41,56,8,25,43,62,18,39,61,20,44};
static const int piln[24]={10,7,11,17,18,3,5,16,8,21,24,4,15,23,19,13,12,2,20,14,22,9,6,1};
#define ROTL(x,y) (((x)<<(y))|((x)>>(64-(y))))
static void kf(uint64_t st[25]){uint64_t t,bc[5];for(int r=0;r<24;r++){for(int i=0;i<5;i++)bc[i]=st[i]^st[i+5]^st[i+10]^st[i+15]^st[i+20];for(int i=0;i<5;i++){t=bc[(i+4)%5]^ROTL(bc[(i+1)%5],1);for(int j=0;j<25;j+=5)st[j+i]^=t;}t=st[1];for(int i=0;i<24;i++){int j=piln[i];bc[0]=st[j];st[j]=ROTL(t,rotc[i]);t=bc[0];}for(int j=0;j<25;j+=5){for(int i=0;i<5;i++)bc[i]=st[j+i];for(int i=0;i<5;i++)st[j+i]^=(~bc[(i+1)%5])&bc[(i+2)%5];}st[0]^=RC[r];}}
static uint8_t base[136];
static volatile int found=0;
static void hash(const uint8_t*in,uint8_t out[32]){uint64_t st[25];memset(st,0,sizeof st);for(int i=0;i<17;i++){uint64_t w;memcpy(&w,in+8*i,8);st[i]^=w;}kf(st);memcpy(out,st,32);}
void* work(void*arg){long id=(long)arg;uint8_t buf[136];memcpy(buf,base,136);uint8_t out[32];
 // salt occupies bytes 21..52; we vary bytes 45..52 (low 8 bytes), byte 44 = thread id
 buf[44]=(uint8_t)(id+1);
 for(uint64_t n=0;!found;n++){for(int k=0;k<8;k++)buf[52-k]=(uint8_t)(n>>(8*k));hash(buf,out);
  if(out[12]==0&&out[13]==0&&out[14]==0&&out[15]==0){found=1;printf("salt=0x");for(int i=21;i<53;i++)printf("%02x",buf[i]);printf(" addr=0x");for(int i=12;i<32;i++)printf("%02x",out[i]);printf("\n");fflush(stdout);}}
 return 0;}
int main(int argc,char**argv){memset(base,0,136);base[0]=0xff; /* factory zeros bytes1..20 */
 const char*h=argv[1];for(int i=0;i<32;i++){unsigned v;sscanf(h+2+2*i,"%2x",&v);base[53+i]=v;}
 base[85]=0x01;base[135]|=0x80;
 // self-test: print hash for salt=0
 uint8_t o[32];hash(base,o);printf("salt0 addr=0x");for(int i=12;i<32;i++)printf("%02x",o[i]);printf("\n");fflush(stdout);
 pthread_t t[4];for(long i=0;i<4;i++)pthread_create(&t[i],0,work,(void*)i);for(int i=0;i<4;i++)pthread_join(t[i],0);return 0;}
