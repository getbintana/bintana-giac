#!/usr/bin/env python3
"""Pure tests for the identity checker's splitting, runnable without the engine."""
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from check import clauses, equalities, zero  # noqa: E402


class Split(unittest.TestCase):
    def test_clauses(self):
        self.assertEqual(clauses("a,b"), ["a", "b"])
        self.assertEqual(clauses("f(a,b),c"), ["f(a,b)", "c"])
        self.assertEqual(clauses("[x=1,y=2],z"), ["[x=1,y=2]", "z"])

    def test_equalities(self):
        self.assertEqual(equalities("a=b"), ["a", "b"])
        self.assertIsNone(equalities("a<b"))
        self.assertIsNone(equalities("a>=b"))
        self.assertEqual(equalities("a=b=c"), ["a", "b", "c"])
        self.assertIsNone(equalities("f(a=1,b)"))

    def test_zero(self):
        self.assertTrue(zero("0"))
        self.assertTrue(zero("1e-12"))
        self.assertFalse(zero("1"))
        self.assertFalse(zero("x"))
        self.assertFalse(zero(""))


if __name__ == "__main__":
    unittest.main(verbosity=2)
