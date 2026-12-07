import time
import random

start = time.time()
print(f'Program started: Hello from Polyptych')
time.sleep(1 + random.random())
end = time.time()
print(f'Program ended: ran for {end - start:.2f} seconds')

start = time.time()
print("TLE expected")
time.sleep(20 + random.random())
end = time.time()
print(f'Program ended: ran for {end - start:.2f} seconds')

print("MLE expected")
arr = [1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10]
arr2 = []
for i in range(100000):
    for a in arr:
        arr2.append(a)
print(len(arr2))

print("OLE expected")
for i in range(10000):
  print(i)
