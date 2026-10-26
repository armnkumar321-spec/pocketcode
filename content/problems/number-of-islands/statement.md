# Number of Islands

A map shows land (`#`) and water (`.`). Land cells that touch up, down, left or right belong to the same island. Count the islands.

## Input

The first line holds $h$ and $w$, then $h$ lines of $w$ characters.

## Output

Print the number of islands.

## Constraints

$1 \le h, w \le 1000$. Recursive depth-first search may overflow the stack on large maps; an explicit stack or BFS is safer.
