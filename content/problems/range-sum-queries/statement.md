# Range Sum Queries

Answer $q$ questions of the form "what is $a_l + a_{l+1} + \dots + a_r$?". Recomputing each sum from scratch is too slow.

## Input

The first line holds $n$ and $q$. The second line holds $n$ integers. Each of the next $q$ lines holds $l$ and $r$ ($1$-based, inclusive).

## Output

One answer per line.

## Constraints

$1 \le n, q \le 2 \cdot 10^5$, $|a_i| \le 10^9$.
