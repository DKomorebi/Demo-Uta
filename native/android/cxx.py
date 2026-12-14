import struct,subprocess,zlib,pathlib,binascii,hashlib
base=pathlib.Path('build/tooling')
def chunk(a,b):
    return subprocess.check_output(['curl.exe','--retry','2','-fsSL','-r',f'{a}-{b}','https://dl.google.com/android/repository/android-ndk-r27d-windows.zip'])
hashes = {
    "arm64-v8a": "d523468d62d9b603cb3354294d70d4b2feabf2c3f1e43b0c96c9aabf32813708",
    "x86_64": "3d8817f3a50515665b9152c620dedfd8509f84b68307f5f7ef20a75d9ae08f69",
}
def valid(arch):
    lib=base/'cxx'/arch/'libc++_shared.so'
    return lib.is_file() and hashlib.sha256(lib.read_bytes()).hexdigest()==hashes[arch]
if all(valid(arch) for arch in hashes): quit()
tail=chunk("",65536)
pos=tail.rindex(b'PK\x05\x06')
size,offset=struct.unpack_from('<II',tail,pos+12)
data=chunk(offset,offset+size-1)
i=0
while i<len(data):
    assert data[i:i+4]==b'PK\x01\x02'
    crc,packed,unpacked,n,x,c=struct.unpack_from('<IIIHHH',data,i+16)
    start=struct.unpack_from('<I',data,i+42)[0]
    name=data[i+46:i+46+n].decode()
    i+=46+n+x+c
    if not name.endswith('/libc++_shared.so'):continue
    arch={'aarch64-linux-android':'arm64-v8a','x86_64-linux-android':'x86_64'}.get(name.split('/')[-2])
    if not arch:continue
    raw=chunk(start,start+packed+4095)
    assert raw[:4]==b'PK\x03\x04'
    index=30+sum(struct.unpack_from('<HH',raw,26))
    content=zlib.decompress(raw[index:index+packed],-15)
    assert len(content)==unpacked and binascii.crc32(content)==crc
    folder=base/'cxx'/arch
    folder.mkdir(exist_ok=True,parents=True)
    if hashlib.sha256(content).hexdigest()!=hashes[arch]: raise ValueError(name)
    (folder/'libc++_shared.so').write_bytes(content)

if not all(valid(arch) for arch in hashes): raise ValueError('Incomplete Android C++ libraries')
