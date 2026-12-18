const MAX_DECIMALS = 100;

export default function (value: number): number {
    const [mantissa, exponent = '0'] = value.toString().split('e');
    const decimals = (mantissa.split('.')[1]?.length ?? 0) - Number(exponent);

    return Math.min(Math.max(decimals, 0), MAX_DECIMALS);
}
