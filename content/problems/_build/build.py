#!/usr/bin/env python3
"""
Builds the seed problem packages in content/problems/<slug>/ (Blueprint §17: problems are authored
as files, versioned and reviewable in Git, and imported by a CLI).

Each problem has an original statement, samples, a seeded test generator and a reference
solution; expected outputs come from the reference solution, so statement and tests can never
drift apart. Run:  python3 -I content/problems/_build/build.py
"""
import math
import os
import random
import shutil
import sys
from collections import deque
import heapq

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROBLEMS = []


def problem(**meta):
    def wrap(fn):
        PROBLEMS.append({**meta, 'impl': fn})
        return fn
    return wrap


def ints(s):
    return list(map(int, s.split()))


def join(xs, sep=' '):
    return sep.join(map(str, xs))


# --------------------------------------------------------------------------- easy

@problem(slug='sum-of-two', title='Sum of Two', difficulty='easy', tags=['math', 'basics'], checker='exact',
         statement='Read two integers and print their sum. This is the classic first problem: use it to check how input and output work.',
         input_format='One line with two integers $a$ and $b$.',
         output_format='Print $a + b$.',
         constraints='$-10^{18} \\le a, b \\le 10^{18}$ (the sum may not fit in 32 bits).',
         samples=['2 3\n', '-7 10\n'])
class SumOfTwo:
    @staticmethod
    def solve(inp):
        a, b = ints(inp)
        return f'{a + b}\n'

    @staticmethod
    def gen(r):
        big = 10 ** 18
        return ['0 0\n', f'{big} {big}\n', f'{-big} {-big}\n', f'{big} {-big}\n'] + [
            f'{r.randint(-big, big)} {r.randint(-big, big)}\n' for _ in range(4)]


@problem(slug='even-or-odd', title='Even or Odd', difficulty='easy', tags=['math', 'basics'], checker='exact',
         statement='For each number, decide whether it is even or odd.',
         input_format='The first line holds $n$. Each of the next $n$ lines holds an integer $x$.',
         output_format='For each $x$ print `EVEN` or `ODD` on its own line.',
         constraints='$1 \\le n \\le 10^5$, $-10^9 \\le x \\le 10^9$.',
         samples=['3\n4\n7\n0\n', '2\n-3\n-8\n'])
class EvenOdd:
    @staticmethod
    def solve(inp):
        xs = ints(inp)[1:]
        return ''.join('EVEN\n' if x % 2 == 0 else 'ODD\n' for x in xs)

    @staticmethod
    def gen(r):
        def case(n):
            return f'{n}\n' + ''.join(f'{r.randint(-10**9, 10**9)}\n' for _ in range(n))
        return ['1\n-1\n', '1\n1000000000\n', case(10), case(1000), case(100000)]


@problem(slug='maximum-of-array', title='Maximum of an Array', difficulty='easy', tags=['arrays', 'basics'], checker='exact',
         statement='Find the largest value in a list of integers, and the 1-based position where it first appears.',
         input_format='The first line holds $n$. The second line holds $n$ integers $a_1 \\dots a_n$.',
         output_format='Print the maximum value and the smallest index $i$ with $a_i$ equal to it, separated by a space.',
         constraints='$1 \\le n \\le 2 \\cdot 10^5$, $|a_i| \\le 10^9$.',
         samples=['5\n3 9 2 9 1\n', '3\n-5 -2 -9\n'])
class MaxArray:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        a = v[1:]
        m = max(a)
        return f'{m} {a.index(m) + 1}\n'

    @staticmethod
    def gen(r):
        def case(n, lo=-10**9, hi=10**9):
            return f'{n}\n{join(r.randint(lo, hi) for _ in range(n))}\n'
        return ['1\n42\n', '4\n7 7 7 7\n', case(10, -5, 5), case(1000), case(200000)]


@problem(slug='count-vowels', title='Count the Vowels', difficulty='easy', tags=['strings', 'basics'], checker='exact',
         statement='Count how many vowels (`a`, `e`, `i`, `o`, `u`, in either case) a line of text contains.',
         input_format='One line of text made of letters, digits, spaces and punctuation.',
         output_format='Print the number of vowels.',
         constraints='The line has between 1 and $10^5$ characters.',
         samples=['Hello World\n', 'PocketCode makes coding EASY!\n'])
class Vowels:
    @staticmethod
    def solve(inp):
        line = inp.rstrip('\n')
        return f'{sum(c in "aeiouAEIOU" for c in line)}\n'

    @staticmethod
    def gen(r):
        alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ,.!?'
        def case(n):
            return ''.join(r.choice(alphabet) for _ in range(n)).strip() + 'x\n'
        return ['bcd fgh\n', 'AEIOUaeiou\n', case(50), case(5000), case(100000)]


@problem(slug='reverse-words', title='Reverse the Words', difficulty='easy', tags=['strings'], checker='exact',
         statement='Print the words of a sentence in reverse order. Words are separated by one or more spaces; print them separated by single spaces.',
         input_format='One line with at least one word.',
         output_format='The words in reverse order, separated by single spaces.',
         constraints='The line has at most $10^5$ characters. Words contain only letters and digits.',
         samples=['the quick brown fox\n', '  hello   world  \n'])
class ReverseWords:
    @staticmethod
    def solve(inp):
        return join(inp.split()[::-1]) + '\n'

    @staticmethod
    def gen(r):
        def word():
            return ''.join(r.choice('abcdefghijklmnopqrstuvwxyz0123456789') for _ in range(r.randint(1, 8)))
        def case(n):
            return '   '.join(word() for _ in range(n)) + '\n'
        return ['single\n', case(5), case(100), case(10000)]


@problem(slug='fizz-buzz', title='Fizz Buzz', difficulty='easy', tags=['basics', 'loops'], checker='exact',
         statement='For each number from 1 to $n$, print `Fizz` if it is divisible by 3, `Buzz` if it is divisible by 5, `FizzBuzz` if it is divisible by both, and the number itself otherwise.',
         input_format='One integer $n$.',
         output_format='$n$ lines as described.',
         constraints='$1 \\le n \\le 10^5$.',
         samples=['5\n', '15\n'])
class FizzBuzz:
    @staticmethod
    def solve(inp):
        n = int(inp)
        out = []
        for i in range(1, n + 1):
            out.append('FizzBuzz' if i % 15 == 0 else 'Fizz' if i % 3 == 0 else 'Buzz' if i % 5 == 0 else str(i))
        return '\n'.join(out) + '\n'

    @staticmethod
    def gen(r):
        return ['1\n', '3\n', '30\n', '1000\n', '100000\n']


@problem(slug='digit-sum', title='Sum of Digits', difficulty='easy', tags=['math', 'strings'], checker='exact',
         statement='Given a non-negative integer that may have up to 100 000 digits, print the sum of its digits.',
         input_format='One line with the number (no leading zeros unless the number is 0).',
         output_format='Print the sum of the digits.',
         constraints='The number has between 1 and $10^5$ digits.',
         samples=['12345\n', '0\n'])
class DigitSum:
    @staticmethod
    def solve(inp):
        return f'{sum(int(c) for c in inp.strip())}\n'

    @staticmethod
    def gen(r):
        def case(n):
            return str(r.randint(1, 9)) + ''.join(str(r.randint(0, 9)) for _ in range(n - 1)) + '\n'
        return ['9\n', '1000000\n', case(20), case(1000), '9' * 100000 + '\n']


@problem(slug='palindrome', title='Palindrome Check', difficulty='easy', tags=['strings', 'two-pointers'], checker='exact',
         statement='A phrase is a palindrome if, after keeping only letters and digits and ignoring case, it reads the same forwards and backwards. Decide whether a phrase is a palindrome.',
         input_format='One line of text.',
         output_format='Print `YES` or `NO`.',
         constraints='The line has between 1 and $10^5$ characters and contains at least one letter or digit.',
         samples=['A man, a plan, a canal: Panama\n', 'race a car\n'])
class Palindrome:
    @staticmethod
    def solve(inp):
        s = [c.lower() for c in inp if c.isalnum()]
        return 'YES\n' if s == s[::-1] else 'NO\n'

    @staticmethod
    def gen(r):
        def pal(n):
            half = ''.join(r.choice('abcXYZ019') for _ in range(n))
            return (half + half[::-1]).upper()[:n] + half[::-1] + '\n'
        def rand(n):
            return ''.join(r.choice('ab ,.') for _ in range(n)) + 'q\n'
        return ['x\n', 'No lemon, no melon\n', pal(50), rand(60), pal(40000), rand(100000)]


@problem(slug='second-largest', title='Second Largest', difficulty='easy', tags=['arrays'], checker='exact',
         statement='Print the second largest *distinct* value in a list, or `-1` if every value is the same.',
         input_format='The first line holds $n$, the second $n$ integers.',
         output_format='The second largest distinct value, or `-1`.',
         constraints='$1 \\le n \\le 2 \\cdot 10^5$, $0 \\le a_i \\le 10^9$.',
         samples=['5\n4 1 4 3 2\n', '3\n7 7 7\n'])
class SecondLargest:
    @staticmethod
    def solve(inp):
        a = set(ints(inp)[1:])
        if len(a) < 2:
            return '-1\n'
        return f'{sorted(a)[-2]}\n'

    @staticmethod
    def gen(r):
        def case(n, hi=10**9):
            return f'{n}\n{join(r.randint(0, hi) for _ in range(n))}\n'
        return ['1\n5\n', '2\n0 1000000000\n', case(10, 3), case(1000), case(200000)]


@problem(slug='count-primes', title='Count Primes', difficulty='easy', tags=['math', 'sieve'], checker='exact',
         statement='Count the prime numbers that are less than or equal to $n$.',
         input_format='One integer $n$.',
         output_format='Print how many primes $p$ satisfy $2 \\le p \\le n$.',
         constraints='$1 \\le n \\le 5 \\cdot 10^6$. A sieve is fast enough; trial division is not.',
         samples=['10\n', '2\n'])
class CountPrimes:
    @staticmethod
    def solve(inp):
        n = int(inp)
        if n < 2:
            return '0\n'
        sieve = bytearray([1]) * (n + 1)
        sieve[0] = sieve[1] = 0
        for i in range(2, int(n ** 0.5) + 1):
            if sieve[i]:
                sieve[i * i::i] = bytearray(len(range(i * i, n + 1, i)))
        return f'{sum(sieve)}\n'

    @staticmethod
    def gen(r):
        return ['1\n', '3\n', '100\n', '99991\n', '1000000\n', '5000000\n']


@problem(slug='gcd-and-lcm', title='GCD and LCM', difficulty='easy', tags=['math', 'number-theory'], checker='exact',
         statement='For each pair of positive integers print their greatest common divisor and least common multiple.',
         input_format='The first line holds $t$. Each of the next $t$ lines holds two integers $a$ and $b$.',
         output_format='For each pair print `gcd lcm` on its own line.',
         constraints='$1 \\le t \\le 10^4$, $1 \\le a, b \\le 10^9$ (the LCM can reach $10^{18}$).',
         samples=['3\n12 18\n7 5\n100 100\n'])
class GcdLcm:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        out = []
        for i in range(v[0]):
            a, b = v[1 + 2 * i], v[2 + 2 * i]
            g = math.gcd(a, b)
            out.append(f'{g} {a // g * b}')
        return '\n'.join(out) + '\n'

    @staticmethod
    def gen(r):
        def case(t):
            return f'{t}\n' + ''.join(f'{r.randint(1, 10**9)} {r.randint(1, 10**9)}\n' for _ in range(t))
        return ['1\n1 1\n', '1\n1000000000 999999999\n', case(10), case(10000)]


@problem(slug='temperature-conversion', title='Temperature Conversion', difficulty='easy', tags=['math', 'floating-point'], checker='float',
         statement='Convert temperatures from Celsius to Fahrenheit using $F = C \\cdot 9/5 + 32$.',
         input_format='The first line holds $n$. The next line holds $n$ real numbers $C_i$.',
         output_format='Print the $n$ converted values separated by spaces. Answers within $10^{-6}$ (absolute or relative) are accepted.',
         constraints='$1 \\le n \\le 10^5$, $-273.15 \\le C_i \\le 10^6$.',
         samples=['3\n0 100 -40\n', '1\n36.6\n'])
class Temperature:
    @staticmethod
    def solve(inp):
        vals = list(map(float, inp.split()[1:]))
        return join(f'{c * 9 / 5 + 32:.6f}' for c in vals) + '\n'

    @staticmethod
    def gen(r):
        def case(n):
            return f'{n}\n{join(round(r.uniform(-273.15, 10**6), 3) for _ in range(n))}\n'
        return ['1\n-273.15\n', case(10), case(1000), case(100000)]


@problem(slug='word-frequency', title='Most Frequent Word', difficulty='easy', tags=['strings', 'hashing'], checker='exact',
         statement='Find the word that appears most often in a text. If several words tie, print the one that comes first alphabetically.',
         input_format='The first line holds $n$, the number of words. The second line holds $n$ lowercase words.',
         output_format='Print the word and how many times it appears.',
         constraints='$1 \\le n \\le 10^5$, each word has 1 to 10 letters.',
         samples=['6\nthe cat and the hat the\n', '4\nb a b a\n'])
class WordFreq:
    @staticmethod
    def solve(inp):
        words = inp.split()[1:]
        counts = {}
        for w in words:
            counts[w] = counts.get(w, 0) + 1
        best = min(counts.items(), key=lambda kv: (-kv[1], kv[0]))
        return f'{best[0]} {best[1]}\n'

    @staticmethod
    def gen(r):
        def case(n, vocab):
            words = [''.join(r.choice('abcde') for _ in range(r.randint(1, 3))) for _ in range(vocab)]
            return f'{n}\n{join(r.choice(words) for _ in range(n))}\n'
        return ['1\nsolo\n', case(20, 5), case(1000, 50), case(100000, 2000)]


@problem(slug='prefix-sums', title='Running Total', difficulty='easy', tags=['arrays', 'prefix-sums'], checker='exact',
         statement='Print the running total of a list: the $i$-th output is $a_1 + a_2 + \\dots + a_i$.',
         input_format='The first line holds $n$, the second $n$ integers.',
         output_format='The $n$ running totals separated by spaces.',
         constraints='$1 \\le n \\le 2 \\cdot 10^5$, $|a_i| \\le 10^9$ (totals need 64-bit integers).',
         samples=['4\n1 2 3 4\n', '3\n5 -10 5\n'])
class PrefixSums:
    @staticmethod
    def solve(inp):
        a = ints(inp)[1:]
        s = 0
        out = []
        for x in a:
            s += x
            out.append(s)
        return join(out) + '\n'

    @staticmethod
    def gen(r):
        def case(n):
            return f'{n}\n{join(r.randint(-10**9, 10**9) for _ in range(n))}\n'
        return ['1\n0\n', f'5\n{join([10**9] * 5)}\n', case(100), case(200000)]


@problem(slug='matrix-transpose', title='Transpose a Matrix', difficulty='easy', tags=['arrays', 'matrices'], checker='token',
         statement='Print the transpose of an $r \\times c$ matrix: row $i$ of the output is column $i$ of the input.',
         input_format='The first line holds $r$ and $c$. Then $r$ lines follow, each with $c$ integers.',
         output_format='$c$ lines with $r$ integers each.',
         constraints='$1 \\le r, c \\le 500$, values fit in 32-bit integers.',
         samples=['2 3\n1 2 3\n4 5 6\n'])
class Transpose:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        rr, cc = v[0], v[1]
        m = [v[2 + i * cc:2 + (i + 1) * cc] for i in range(rr)]
        return '\n'.join(join(m[i][j] for i in range(rr)) for j in range(cc)) + '\n'

    @staticmethod
    def gen(r):
        def case(rr, cc):
            return f'{rr} {cc}\n' + ''.join(join(r.randint(-1000, 1000) for _ in range(cc)) + '\n' for _ in range(rr))
        return ['1 1\n7\n', case(1, 5), case(5, 1), case(30, 40), case(500, 500)]


@problem(slug='balanced-brackets', title='Balanced Brackets', difficulty='easy', tags=['stacks', 'strings'], checker='exact',
         statement='A string of brackets `()[]{}` is balanced if every opening bracket is closed by the matching bracket in the right order. Decide whether each string is balanced.',
         input_format='The first line holds $t$. Each of the next $t$ lines holds a non-empty bracket string.',
         output_format='For each string print `YES` or `NO`.',
         constraints='$1 \\le t \\le 100$, total length at most $2 \\cdot 10^5$.',
         samples=['3\n([]{})\n([)]\n((\n'])
class Brackets:
    @staticmethod
    def solve(inp):
        lines = inp.split()
        out = []
        pairs = {')': '(', ']': '[', '}': '{'}
        for s in lines[1:]:
            st = []
            ok = True
            for c in s:
                if c in '([{':
                    st.append(c)
                elif not st or st.pop() != pairs[c]:
                    ok = False
                    break
            out.append('YES' if ok and not st else 'NO')
        return '\n'.join(out) + '\n'

    @staticmethod
    def gen(r):
        def balanced(n):
            s, st = [], []
            for _ in range(n):
                if st and r.random() < 0.5:
                    s.append({'(': ')', '[': ']', '{': '}'}[st.pop()])
                else:
                    c = r.choice('([{')
                    st.append(c)
                    s.append(c)
            while st:
                s.append({'(': ')', '[': ']', '{': '}'}[st.pop()])
            return ''.join(s)
        def broken(n):
            b = list(balanced(n))
            i = r.randrange(len(b))
            b[i] = r.choice(')]}([{'.replace(b[i], ''))
            return ''.join(b)
        cases = [balanced(r.randint(1, 30)) if i % 2 else broken(r.randint(1, 30)) for i in range(40)]
        big = [balanced(50000), broken(50000)]
        return [f'{len(cases)}\n' + '\n'.join(cases) + '\n', '2\n' + '\n'.join(big) + '\n', '1\n)\n']


@problem(slug='binary-to-decimal', title='Binary to Decimal', difficulty='easy', tags=['math', 'strings'], checker='exact',
         statement='Convert binary numbers to decimal.',
         input_format='The first line holds $t$. Each of the next $t$ lines holds a binary string without leading zeros (or just `0`).',
         output_format='For each string, its value in decimal.',
         constraints='$1 \\le t \\le 10^4$, each string has at most 62 digits.',
         samples=['3\n101\n0\n11111111\n'])
class BinToDec:
    @staticmethod
    def solve(inp):
        return '\n'.join(str(int(s, 2)) for s in inp.split()[1:]) + '\n'

    @staticmethod
    def gen(r):
        def b():
            n = r.randint(1, 62)
            return '1' + ''.join(r.choice('01') for _ in range(n - 1))
        return ['1\n1\n', f'1\n{"1" * 62}\n', '20\n' + '\n'.join(b() for _ in range(20)) + '\n',
                '10000\n' + '\n'.join(b() for _ in range(10000)) + '\n']


@problem(slug='anagrams', title='Anagrams', difficulty='easy', tags=['strings', 'sorting'], checker='exact',
         statement='Two words are anagrams if one is a rearrangement of the other. Decide for each pair.',
         input_format='The first line holds $t$. Each of the next $t$ lines holds two lowercase words.',
         output_format='For each pair print `YES` or `NO`.',
         constraints='$1 \\le t \\le 10^4$, each word has 1 to 100 letters.',
         samples=['3\nlisten silent\nhello world\naab aba\n'])
class Anagrams:
    @staticmethod
    def solve(inp):
        v = inp.split()
        out = []
        for i in range(int(v[0])):
            a, b = v[1 + 2 * i], v[2 + 2 * i]
            out.append('YES' if sorted(a) == sorted(b) else 'NO')
        return '\n'.join(out) + '\n'

    @staticmethod
    def gen(r):
        def pair():
            w = ''.join(r.choice('abcde') for _ in range(r.randint(1, 100)))
            l = list(w)
            r.shuffle(l)
            if r.random() < 0.4:
                l[r.randrange(len(l))] = r.choice('abcdef')
            return f'{w} {"".join(l)}'
        return ['1\na a\n', '1\nab abc\n', '50\n' + '\n'.join(pair() for _ in range(50)) + '\n',
                '10000\n' + '\n'.join(pair() for _ in range(10000)) + '\n']


@problem(slug='missing-number', title='The Missing Number', difficulty='easy', tags=['math', 'arrays'], checker='exact',
         statement='The numbers $1, 2, \\dots, n$ were written down, shuffled, and one of them was lost. Find it.',
         input_format='The first line holds $n$. The second line holds the remaining $n - 1$ numbers.',
         output_format='Print the missing number.',
         constraints='$2 \\le n \\le 2 \\cdot 10^5$.',
         samples=['5\n3 1 5 2\n', '2\n2\n'])
class Missing:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        n = v[0]
        return f'{n * (n + 1) // 2 - sum(v[1:])}\n'

    @staticmethod
    def gen(r):
        def case(n, miss=None):
            a = list(range(1, n + 1))
            a.remove(miss if miss else r.randint(1, n))
            r.shuffle(a)
            return f'{n}\n{join(a)}\n'
        return [case(2, 1), case(10, 10), case(1000), case(200000)]


@problem(slug='rotate-array', title='Rotate an Array', difficulty='easy', tags=['arrays'], checker='exact',
         statement='Rotate a list to the right by $k$ steps: each element moves $k$ places to the right, wrapping around the end.',
         input_format='The first line holds $n$ and $k$. The second line holds $n$ integers.',
         output_format='The rotated list.',
         constraints='$1 \\le n \\le 2 \\cdot 10^5$, $0 \\le k \\le 10^{18}$.',
         samples=['5 2\n1 2 3 4 5\n', '3 4\n7 8 9\n'])
class Rotate:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        n, k = v[0], v[1]
        a = v[2:]
        k %= n
        return join(a[n - k:] + a[:n - k]) + '\n'

    @staticmethod
    def gen(r):
        def case(n, k):
            return f'{n} {k}\n{join(r.randint(-100, 100) for _ in range(n))}\n'
        return [case(1, 10**18), case(6, 0), case(6, 6), case(1000, 999), case(200000, r.randint(0, 10**18))]


# --------------------------------------------------------------------------- medium

@problem(slug='two-sum', title='Two Sum', difficulty='medium', tags=['hashing', 'arrays'], checker='exact',
         statement='Find two different positions $i < j$ with $a_i + a_j = t$. Exactly one such pair exists.',
         input_format='The first line holds $n$ and $t$. The second line holds $n$ integers.',
         output_format='Print the 1-based indices $i$ and $j$.',
         constraints='$2 \\le n \\le 2 \\cdot 10^5$, $|a_i|, |t| \\le 10^9$. An $O(n^2)$ scan is too slow for the largest tests.',
         samples=['4 9\n2 7 11 15\n', '3 6\n3 2 4\n'])
class TwoSum:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        n, t = v[0], v[1]
        seen = {}
        for j, x in enumerate(v[2:], 1):
            if t - x in seen:
                return f'{seen[t - x]} {j}\n'
            seen.setdefault(x, j)
        raise ValueError('no pair')

    @staticmethod
    def gen(r):
        def case(n):
            # Distinct values from a set where no two sum to t except the planted pair.
            t = 10**9 + 7
            vals = r.sample(range(1, 4 * 10**8), n - 2)  # all < t/2, so no two of them reach t
            x = r.randint(1, 10**8)
            a = vals + [x, t - x]
            r.shuffle(a)
            return f'{n} {t}\n{join(a)}\n'
        return ['2 0\n-5 5\n', case(10), case(1000), case(200000)]


@problem(slug='longest-unique-substring', title='Longest Substring Without Repeats', difficulty='medium', tags=['strings', 'sliding-window'], checker='exact',
         statement='Find the length of the longest contiguous substring in which no character appears twice.',
         input_format='One line with a string of printable ASCII characters (no spaces).',
         output_format='Print the length.',
         constraints='The string has between 1 and $2 \\cdot 10^5$ characters.',
         samples=['abcabcbb\n', 'bbbbb\n', 'pwwkew\n'])
class LongestUnique:
    @staticmethod
    def solve(inp):
        s = inp.strip()
        last = {}
        best = start = 0
        for i, c in enumerate(s):
            if c in last and last[c] >= start:
                start = last[c] + 1
            last[c] = i
            best = max(best, i - start + 1)
        return f'{best}\n'

    @staticmethod
    def gen(r):
        def case(n, alpha):
            return ''.join(r.choice(alpha) for _ in range(n)) + '\n'
        return ['a\n', 'abcdefghijklmnopqrstuvwxyz\n', case(100, 'abc'), case(10000, 'abcdefghijklmnopqrstuvwxyz'),
                case(200000, '!"#$%&()*+-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ')]


@problem(slug='max-subarray', title='Maximum Subarray Sum', difficulty='medium', tags=['dp', 'arrays'], checker='exact',
         statement='Find the largest possible sum of a non-empty contiguous part of a list.',
         input_format='The first line holds $n$, the second $n$ integers.',
         output_format='Print the maximum subarray sum.',
         constraints='$1 \\le n \\le 2 \\cdot 10^5$, $|a_i| \\le 10^9$.',
         samples=['9\n-2 1 -3 4 -1 2 1 -5 4\n', '3\n-3 -1 -2\n'])
class Kadane:
    @staticmethod
    def solve(inp):
        a = ints(inp)[1:]
        best = cur = a[0]
        for x in a[1:]:
            cur = max(x, cur + x)
            best = max(best, cur)
        return f'{best}\n'

    @staticmethod
    def gen(r):
        def case(n, lo=-10**9, hi=10**9):
            return f'{n}\n{join(r.randint(lo, hi) for _ in range(n))}\n'
        return ['1\n-7\n', case(10, -5, 5), case(1000), case(200000, -10**9, 10**9), case(200000, 1, 10**9)]


@problem(slug='merge-intervals', title='Merge Intervals', difficulty='medium', tags=['sorting', 'intervals'], checker='exact',
         statement='Merge all overlapping intervals. Two intervals $[a, b]$ and $[c, d]$ overlap if they share at least one point (so $[1,2]$ and $[2,3]$ merge).',
         input_format='The first line holds $n$. Each of the next $n$ lines holds $l_i$ and $r_i$.',
         output_format='First the number of merged intervals $m$, then $m$ lines `l r` sorted by $l$.',
         constraints='$1 \\le n \\le 10^5$, $0 \\le l_i \\le r_i \\le 10^9$.',
         samples=['4\n1 3\n2 6\n8 10\n15 18\n', '2\n1 4\n4 5\n'])
class MergeIntervals:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        iv = sorted((v[1 + 2 * i], v[2 + 2 * i]) for i in range(v[0]))
        out = []
        for l, rr in iv:
            if out and l <= out[-1][1]:
                out[-1][1] = max(out[-1][1], rr)
            else:
                out.append([l, rr])
        return f'{len(out)}\n' + ''.join(f'{l} {rr}\n' for l, rr in out)

    @staticmethod
    def gen(r):
        def case(n, span):
            rows = []
            for _ in range(n):
                l = r.randint(0, span)
                rows.append(f'{l} {l + r.randint(0, span // 50 + 1)}')
            return f'{n}\n' + '\n'.join(rows) + '\n'
        return ['1\n5 5\n', case(20, 100), case(1000, 10**5), case(100000, 10**9)]


@problem(slug='kth-smallest', title='K-th Smallest', difficulty='medium', tags=['sorting', 'selection'], checker='exact',
         statement='Print the $k$-th smallest value of a list (counting duplicates).',
         input_format='The first line holds $n$ and $k$, the second $n$ integers.',
         output_format='Print the $k$-th smallest value.',
         constraints='$1 \\le k \\le n \\le 2 \\cdot 10^5$, $|a_i| \\le 10^9$.',
         samples=['5 2\n7 10 4 3 20\n', '4 4\n1 1 1 1\n'])
class KthSmallest:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        return f'{sorted(v[2:])[v[1] - 1]}\n'

    @staticmethod
    def gen(r):
        def case(n):
            return f'{n} {r.randint(1, n)}\n{join(r.randint(-10**9, 10**9) for _ in range(n))}\n'
        return ['1 1\n0\n', case(10), case(1000), case(200000)]


@problem(slug='range-sum-queries', title='Range Sum Queries', difficulty='medium', tags=['prefix-sums', 'arrays'], checker='exact',
         statement='Answer $q$ questions of the form "what is $a_l + a_{l+1} + \\dots + a_r$?". Recomputing each sum from scratch is too slow.',
         input_format='The first line holds $n$ and $q$. The second line holds $n$ integers. Each of the next $q$ lines holds $l$ and $r$ ($1$-based, inclusive).',
         output_format='One answer per line.',
         constraints='$1 \\le n, q \\le 2 \\cdot 10^5$, $|a_i| \\le 10^9$.',
         samples=['5 3\n1 2 3 4 5\n1 5\n2 4\n3 3\n'])
class RangeSum:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        n, q = v[0], v[1]
        a = v[2:2 + n]
        p = [0]
        for x in a:
            p.append(p[-1] + x)
        qs = v[2 + n:]
        return '\n'.join(str(p[qs[2 * i + 1]] - p[qs[2 * i] - 1]) for i in range(q)) + '\n'

    @staticmethod
    def gen(r):
        def case(n, q):
            a = join(r.randint(-10**9, 10**9) for _ in range(n))
            qs = []
            for _ in range(q):
                l = r.randint(1, n)
                qs.append(f'{l} {r.randint(l, n)}')
            return f'{n} {q}\n{a}\n' + '\n'.join(qs) + '\n'
        return [case(1, 1), case(10, 10), case(1000, 1000), case(200000, 200000)]


@problem(slug='first-occurrence', title='First Occurrence', difficulty='medium', tags=['binary-search'], checker='exact',
         statement='A list is sorted in non-decreasing order. For each query value, print the 1-based position where it first appears, or `-1` if it is absent.',
         input_format='The first line holds $n$ and $q$. The second line holds the sorted list. The third line holds $q$ query values.',
         output_format='The $q$ answers separated by spaces.',
         constraints='$1 \\le n, q \\le 2 \\cdot 10^5$, $|a_i|, |x| \\le 10^9$.',
         samples=['6 4\n1 2 2 2 5 9\n2 5 3 1\n'])
class FirstOccurrence:
    @staticmethod
    def solve(inp):
        import bisect
        v = ints(inp)
        n, q = v[0], v[1]
        a = v[2:2 + n]
        out = []
        for x in v[2 + n:]:
            i = bisect.bisect_left(a, x)
            out.append(i + 1 if i < n and a[i] == x else -1)
        return join(out) + '\n'

    @staticmethod
    def gen(r):
        def case(n, q, span):
            a = sorted(r.randint(-span, span) for _ in range(n))
            qs = [r.choice(a) if r.random() < 0.6 else r.randint(-span, span) for _ in range(q)]
            return f'{n} {q}\n{join(a)}\n{join(qs)}\n'
        return [case(1, 3, 2), case(20, 20, 10), case(2000, 2000, 1000), case(200000, 200000, 10**9)]


@problem(slug='grid-paths', title='Grid Paths', difficulty='medium', tags=['dp', 'grids'], checker='exact',
         statement='A robot starts at the top-left cell of a grid and may only move right or down. Some cells are blocked (`#`). Count the paths to the bottom-right cell modulo $10^9 + 7$.',
         input_format='The first line holds $h$ and $w$. Then $h$ lines of $w$ characters, each `.` (free) or `#` (blocked).',
         output_format='Print the number of paths modulo $1\\,000\\,000\\,007$.',
         constraints='$1 \\le h, w \\le 1000$.',
         samples=['3 3\n...\n.#.\n...\n', '2 2\n.#\n#.\n'])
class GridPaths:
    @staticmethod
    def solve(inp):
        lines = inp.split()
        h, w = int(lines[0]), int(lines[1])
        g = lines[2:2 + h]
        mod = 10**9 + 7
        dp = [0] * w
        for i in range(h):
            row = g[i]
            for j in range(w):
                if row[j] == '#':
                    dp[j] = 0
                elif i == 0 and j == 0:
                    dp[j] = 1
                else:
                    dp[j] = (dp[j] + (dp[j - 1] if j else 0)) % mod
        return f'{dp[w - 1]}\n'

    @staticmethod
    def gen(r):
        def case(h, w, p):
            rows = [''.join('#' if r.random() < p else '.' for _ in range(w)) for _ in range(h)]
            rows[0] = '.' + rows[0][1:]
            return f'{h} {w}\n' + '\n'.join(rows) + '\n'
        return ['1 1\n.\n', '1 1\n#\n', case(5, 5, 0.2), case(100, 100, 0.1), case(1000, 1000, 0.05), case(1000, 1000, 0)]


@problem(slug='coin-change-ways', title='Coin Change Ways', difficulty='medium', tags=['dp'], checker='exact',
         statement='Count the ways to make the amount $x$ from unlimited coins of the given values, where the order of coins does not matter. Print the count modulo $10^9 + 7$.',
         input_format='The first line holds $n$ and $x$. The second line holds the $n$ distinct coin values.',
         output_format='Print the number of ways modulo $1\\,000\\,000\\,007$.',
         constraints='$1 \\le n \\le 100$, $1 \\le x \\le 10^6$, $1 \\le c_i \\le 10^6$.',
         samples=['3 5\n1 2 5\n', '1 3\n2\n'])
class CoinWays:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        n, x = v[0], v[1]
        mod = 10**9 + 7
        dp = [0] * (x + 1)
        dp[0] = 1
        for c in v[2:2 + n]:
            for s in range(c, x + 1):
                dp[s] = (dp[s] + dp[s - c]) % mod
        return f'{dp[x]}\n'

    @staticmethod
    def gen(r):
        def case(n, x, hi):
            coins = r.sample(range(1, hi + 1), n)
            return f'{n} {x}\n{join(coins)}\n'
        return ['1 1\n1\n', case(5, 100, 20), case(20, 10000, 500), case(100, 100000, 1000)]


@problem(slug='longest-increasing-subsequence', title='Longest Increasing Subsequence', difficulty='medium', tags=['dp', 'binary-search'], checker='exact',
         statement='Find the length of the longest strictly increasing subsequence (not necessarily contiguous).',
         input_format='The first line holds $n$, the second $n$ integers.',
         output_format='Print the length.',
         constraints='$1 \\le n \\le 2 \\cdot 10^5$. An $O(n^2)$ solution is too slow; aim for $O(n \\log n)$.',
         samples=['8\n10 9 2 5 3 7 101 18\n', '4\n7 7 7 7\n'])
class Lis:
    @staticmethod
    def solve(inp):
        import bisect
        tails = []
        for x in ints(inp)[1:]:
            i = bisect.bisect_left(tails, x)
            if i == len(tails):
                tails.append(x)
            else:
                tails[i] = x
        return f'{len(tails)}\n'

    @staticmethod
    def gen(r):
        def case(n, span):
            return f'{n}\n{join(r.randint(-span, span) for _ in range(n))}\n'
        return ['1\n5\n', f'6\n{join(range(6))}\n', case(100, 50), case(5000, 10**9), case(200000, 10**9)]


@problem(slug='maze-shortest-path', title='Shortest Path in a Maze', difficulty='medium', tags=['graphs', 'bfs', 'grids'], checker='exact',
         statement='Find the fewest moves from `S` to `E` in a maze. Each move goes up, down, left or right into a free cell; walls are `#`.',
         input_format='The first line holds $h$ and $w$. Then $h$ lines of $w$ characters using `.`, `#`, `S` and `E` (exactly one each of `S` and `E`).',
         output_format='Print the minimum number of moves, or `-1` if `E` cannot be reached.',
         constraints='$1 \\le h, w \\le 1000$.',
         samples=['3 4\nS..#\n.#..\n...E\n', '1 3\nS#E\n'])
class Maze:
    @staticmethod
    def solve(inp):
        lines = inp.split()
        h, w = int(lines[0]), int(lines[1])
        g = lines[2:2 + h]
        for i in range(h):
            j = g[i].find('S')
            if j >= 0:
                s = (i, j)
        dist = [[-1] * w for _ in range(h)]
        dist[s[0]][s[1]] = 0
        q = deque([s])
        while q:
            i, j = q.popleft()
            if g[i][j] == 'E':
                return f'{dist[i][j]}\n'
            for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                a, b = i + di, j + dj
                if 0 <= a < h and 0 <= b < w and g[a][b] != '#' and dist[a][b] < 0:
                    dist[a][b] = dist[i][j] + 1
                    q.append((a, b))
        return '-1\n'

    @staticmethod
    def gen(r):
        def case(h, w, p):
            cells = [['#' if r.random() < p else '.' for _ in range(w)] for _ in range(h)]
            cells[0][0] = 'S'
            cells[h - 1][w - 1] = 'E'
            return f'{h} {w}\n' + '\n'.join(''.join(row) for row in cells) + '\n'
        return ['1 2\nSE\n', case(10, 10, 0.3), case(100, 100, 0.25), case(1000, 1000, 0.2), case(1000, 1000, 0.45)]


@problem(slug='circle-area', title='Area of Circles', difficulty='easy', tags=['math', 'floating-point', 'geometry'], checker='float',
         statement='Print the area $\\pi r^2$ of each circle.',
         input_format='The first line holds $n$. The second line holds $n$ radii.',
         output_format='The $n$ areas separated by spaces. Answers within $10^{-6}$ (absolute or relative) are accepted.',
         constraints='$1 \\le n \\le 10^5$, $0 \\le r \\le 10^4$.',
         samples=['2\n1 2.5\n'])
class Circles:
    @staticmethod
    def solve(inp):
        return join(f'{math.pi * float(x) ** 2:.9f}' for x in inp.split()[1:]) + '\n'

    @staticmethod
    def gen(r):
        def case(n):
            return f'{n}\n{join(round(r.uniform(0, 10**4), 4) for _ in range(n))}\n'
        return ['1\n0\n', case(10), case(100000)]


# --------------------------------------------------------------------------- hard

@problem(slug='dijkstra', title='Cheapest Route', difficulty='hard', tags=['graphs', 'shortest-paths'], checker='token',
         statement='A country has $n$ cities and $m$ one-way roads with travel costs. Find the cheapest cost from city 1 to every city.',
         input_format='The first line holds $n$ and $m$. Each of the next $m$ lines holds $u$, $v$ and $c$: a road from $u$ to $v$ costing $c$.',
         output_format='$n$ numbers: the cheapest cost from city 1 to cities $1 \\dots n$, or `-1` for unreachable cities.',
         constraints='$1 \\le n \\le 10^5$, $0 \\le m \\le 2 \\cdot 10^5$, $1 \\le c \\le 10^9$ (costs need 64-bit integers).',
         samples=['4 5\n1 2 4\n1 3 1\n3 2 2\n2 4 5\n3 4 10\n', '3 1\n2 3 7\n'])
class Dijkstra:
    @staticmethod
    def solve(inp):
        v = ints(inp)
        n, m = v[0], v[1]
        adj = [[] for _ in range(n + 1)]
        for i in range(m):
            u, w, c = v[2 + 3 * i], v[3 + 3 * i], v[4 + 3 * i]
            adj[u].append((w, c))
        dist = [-1] * (n + 1)
        pq = [(0, 1)]
        best = [None] * (n + 1)
        best[1] = 0
        while pq:
            d, u = heapq.heappop(pq)
            if dist[u] != -1:
                continue
            dist[u] = d
            for w, c in adj[u]:
                nd = d + c
                if dist[w] == -1 and (best[w] is None or nd < best[w]):
                    best[w] = nd
                    heapq.heappush(pq, (nd, w))
        return join(dist[1:]) + '\n'

    @staticmethod
    def gen(r):
        def case(n, m, maxc):
            edges = [f'{r.randint(1, n)} {r.randint(1, n)} {r.randint(1, maxc)}' for _ in range(m)]
            return f'{n} {m}\n' + '\n'.join(edges) + ('\n' if edges else '')
        return ['1 0\n', case(10, 20, 10), case(1000, 5000, 10**6), case(100000, 200000, 10**9), case(100000, 100000, 1)]


@problem(slug='count-inversions', title='Count Inversions', difficulty='hard', tags=['sorting', 'divide-and-conquer'], checker='exact',
         statement='An inversion is a pair of positions $i < j$ with $a_i > a_j$. Count the inversions of a list.',
         input_format='The first line holds $n$, the second $n$ integers.',
         output_format='Print the number of inversions.',
         constraints='$1 \\le n \\le 2 \\cdot 10^5$, $|a_i| \\le 10^9$. The answer can exceed $2^{31}$.',
         samples=['5\n2 4 1 3 5\n', '3\n3 2 1\n'])
class Inversions:
    @staticmethod
    def solve(inp):
        a = ints(inp)[1:]
        def sort(xs):
            if len(xs) <= 1:
                return xs, 0
            mid = len(xs) // 2
            left, x = sort(xs[:mid])
            right, y = sort(xs[mid:])
            merged, inv, i, j = [], x + y, 0, 0
            while i < len(left) and j < len(right):
                if left[i] <= right[j]:
                    merged.append(left[i]); i += 1
                else:
                    merged.append(right[j]); j += 1
                    inv += len(left) - i
            merged += left[i:] + right[j:]
            return merged, inv
        return f'{sort(a)[1]}\n'

    @staticmethod
    def gen(r):
        def case(n, span):
            return f'{n}\n{join(r.randint(-span, span) for _ in range(n))}\n'
        return ['1\n1\n', f'5\n{join([5, 4, 3, 2, 1])}\n', case(100, 10), case(5000, 10**9), f'200000\n{join(range(200000, 0, -1))}\n', case(200000, 10**9)]


@problem(slug='edit-distance', title='Edit Distance', difficulty='hard', tags=['dp', 'strings'], checker='exact',
         statement='Find the minimum number of single-character insertions, deletions and replacements that turn word $a$ into word $b$.',
         input_format='Two lines: the words $a$ and $b$ (lowercase letters).',
         output_format='Print the edit distance.',
         constraints='$1 \\le |a|, |b| \\le 2000$.',
         samples=['horse\nros\n', 'intention\nexecution\n'])
class EditDistance:
    @staticmethod
    def solve(inp):
        a, b = inp.split()[:2]
        prev = list(range(len(b) + 1))
        for i in range(1, len(a) + 1):
            cur = [i] + [0] * len(b)
            ai = a[i - 1]
            for j in range(1, len(b) + 1):
                cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ai != b[j - 1]))
            prev = cur
        return f'{prev[len(b)]}\n'

    @staticmethod
    def gen(r):
        def word(n, alpha='abcd'):
            return ''.join(r.choice(alpha) for _ in range(n))
        return ['a\na\n', 'abc\nxyz\n', f'{word(50)}\n{word(60)}\n', f'{word(800)}\n{word(900)}\n', f'{word(2000)}\n{word(2000, "ab")}\n']


@problem(slug='number-of-islands', title='Number of Islands', difficulty='medium', tags=['graphs', 'dfs', 'grids'], checker='exact',
         statement='A map shows land (`#`) and water (`.`). Land cells that touch up, down, left or right belong to the same island. Count the islands.',
         input_format='The first line holds $h$ and $w$, then $h$ lines of $w$ characters.',
         output_format='Print the number of islands.',
         constraints='$1 \\le h, w \\le 1000$. Recursive depth-first search may overflow the stack on large maps; an explicit stack or BFS is safer.',
         samples=['4 5\n##...\n##..#\n..#..\n...##\n'])
class Islands:
    @staticmethod
    def solve(inp):
        lines = inp.split()
        h, w = int(lines[0]), int(lines[1])
        g = [list(row) for row in lines[2:2 + h]]
        count = 0
        for i in range(h):
            for j in range(w):
                if g[i][j] == '#':
                    count += 1
                    st = [(i, j)]
                    g[i][j] = '.'
                    while st:
                        a, b = st.pop()
                        for da, db in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                            x, y = a + da, b + db
                            if 0 <= x < h and 0 <= y < w and g[x][y] == '#':
                                g[x][y] = '.'
                                st.append((x, y))
        return f'{count}\n'

    @staticmethod
    def gen(r):
        def case(h, w, p):
            return f'{h} {w}\n' + '\n'.join(''.join('#' if r.random() < p else '.' for _ in range(w)) for _ in range(h)) + '\n'
        return ['1 1\n.\n', '1 1\n#\n', case(10, 10, 0.4), case(200, 200, 0.5), case(1000, 1000, 0.45), case(1000, 1000, 0.9)]


@problem(slug='stock-profit', title='Best Time to Trade', difficulty='easy', tags=['arrays', 'greedy'], checker='exact',
         statement='You know a stock\'s price for each of the next $n$ days. Buy once and sell once later (or not at all) to maximise profit.',
         input_format='The first line holds $n$, the second $n$ prices.',
         output_format='Print the maximum profit (0 if no trade makes money).',
         constraints='$1 \\le n \\le 2 \\cdot 10^5$, $1 \\le p_i \\le 10^9$.',
         samples=['6\n7 1 5 3 6 4\n', '5\n7 6 4 3 1\n'])
class Stock:
    @staticmethod
    def solve(inp):
        p = ints(inp)[1:]
        lo, best = p[0], 0
        for x in p[1:]:
            best = max(best, x - lo)
            lo = min(lo, x)
        return f'{best}\n'

    @staticmethod
    def gen(r):
        def case(n):
            return f'{n}\n{join(r.randint(1, 10**9) for _ in range(n))}\n'
        return ['1\n5\n', case(10), case(1000), case(200000)]


# --------------------------------------------------------------------------- writer

def yaml_list(xs):
    return '[' + ', '.join(xs) + ']'


def write_package(p):
    impl = p['impl']
    rnd = random.Random(f'pocketcode:{p["slug"]}')
    folder = os.path.join(ROOT, p['slug'])
    if os.path.isdir(folder):
        shutil.rmtree(folder)
    os.makedirs(os.path.join(folder, 'tests'))

    meta = [
        f'title: {p["title"]}',
        f'difficulty: {p["difficulty"]}',
        f'tags: {yaml_list(p["tags"])}',
        f'timeLimitMs: {p.get("time_ms", 2000)}',
        f'memoryLimitKb: {p.get("mem_kb", 262144)}',
        f'checker: {p["checker"]}',
        'status: published',
    ]
    if p['checker'] == 'float':
        meta.append('floatEpsilon: 1.0e-6')
    with open(os.path.join(folder, 'meta.yaml'), 'w') as f:
        f.write('\n'.join(meta) + '\n')

    with open(os.path.join(folder, 'statement.md'), 'w') as f:
        f.write(f'# {p["title"]}\n\n{p["statement"]}\n\n## Input\n\n{p["input_format"]}\n\n'
                f'## Output\n\n{p["output_format"]}\n\n## Constraints\n\n{p["constraints"]}\n')

    cases = [(True, s) for s in p['samples']] + [(False, s) for s in impl.gen(rnd)]
    for i, (sample, inp) in enumerate(cases, 1):
        name = f'sample-{i:02d}' if sample else f'{i:02d}'
        with open(os.path.join(folder, 'tests', f'{name}.in'), 'w') as f:
            f.write(inp)
        with open(os.path.join(folder, 'tests', f'{name}.out'), 'w') as f:
            f.write(impl.solve(inp))
    return len(cases)


def main():
    slugs = [p['slug'] for p in PROBLEMS]
    assert len(slugs) == len(set(slugs)), 'duplicate slug'
    total = 0
    for p in PROBLEMS:
        n = write_package(p)
        total += n
        print(f'{p["slug"]:34} {p["difficulty"]:6} {n:2} tests')
    print(f'{len(PROBLEMS)} problems, {total} tests')


if __name__ == '__main__':
    sys.setrecursionlimit(10000)
    main()
