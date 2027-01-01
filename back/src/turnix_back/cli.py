"""Command-line entry point: `turnix-back <command>` or `python -m turnix_back.cli`.

Registers the `cli.py` subcommands of every module (design D8). In Cloud Run the
admin job runs the same image with `--args="turnix-back,<command>,..."`.
"""

import argparse
import sys
from collections.abc import Callable, Sequence

from turnix_back.users import cli as users_cli

PROG = "turnix-back"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog=PROG, description="Comandos de administración del back de Turnix."
    )
    subparsers = parser.add_subparsers(
        title="comandos", dest="command", required=True, metavar="<comando>"
    )
    users_cli.register(subparsers)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    handler: Callable[[argparse.Namespace], int] = args.handler
    return handler(args)


if __name__ == "__main__":
    sys.exit(main())
