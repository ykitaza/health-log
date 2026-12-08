
import sys
from PIL import Image
O=sys.argv[1]+'/out/'
ims=[Image.open(O+'final-48.png').resize((384,384),Image.NEAREST),Image.open(O+'final-32.png').resize((384,384),Image.NEAREST)]
fg=Image.open(O+'final-fg-1024.png'); bg=Image.open(O+'final-bg-1024.png').convert('RGBA')
comp=Image.alpha_composite(bg,fg).convert('RGB').crop((171,171,853,853)).resize((384,384),Image.LANCZOS)
mono=Image.new('RGB',(1024,1024),(40,48,70)); m=Image.open(O+'final-mono-1024.png'); mono.paste((200,210,240),(0,0),m.split()[3])
mono=mono.resize((384,384),Image.LANCZOS)
master=Image.open(O+'final-1024.png').resize((384,384),Image.LANCZOS)
c=Image.new('RGB',(384*5+40,384),(255,255,255))
for i,im in enumerate([master,comp,mono]+ims): c.paste(im.convert('RGB'),(i*(384+10),0))
c.save(sys.argv[1]+'/final-check.png')
