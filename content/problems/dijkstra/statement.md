# Cheapest Route

A country has $n$ cities and $m$ one-way roads with travel costs. Find the cheapest cost from city 1 to every city.

## Input

The first line holds $n$ and $m$. Each of the next $m$ lines holds $u$, $v$ and $c$: a road from $u$ to $v$ costing $c$.

## Output

$n$ numbers: the cheapest cost from city 1 to cities $1 \dots n$, or `-1` for unreachable cities.

## Constraints

$1 \le n \le 10^5$, $0 \le m \le 2 \cdot 10^5$, $1 \le c \le 10^9$ (costs need 64-bit integers).
