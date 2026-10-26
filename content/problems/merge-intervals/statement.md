# Merge Intervals

Merge all overlapping intervals. Two intervals $[a, b]$ and $[c, d]$ overlap if they share at least one point (so $[1,2]$ and $[2,3]$ merge).

## Input

The first line holds $n$. Each of the next $n$ lines holds $l_i$ and $r_i$.

## Output

First the number of merged intervals $m$, then $m$ lines `l r` sorted by $l$.

## Constraints

$1 \le n \le 10^5$, $0 \le l_i \le r_i \le 10^9$.
