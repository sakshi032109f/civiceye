import java.util.Scanner;

public class DigitSumProperties {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);

        // 1. Input a number
        System.out.print("Input a number- ");
        int num = Math.abs(sc.nextInt()); // Math.abs handles negative inputs safely

        // 2. Calculate sum of all digits
        int sum = 0;
        int temp = num;
        while (temp > 0) {
            sum += temp % 10;
            temp /= 10;
        }
        System.out.println("Sum is " + sum);

        // 3. Check if the sum is Prime
        boolean isPrime = true;
        if (sum <= 1) {
            isPrime = false;
        } else {
            for (int i = 2; i <= Math.sqrt(sum); i++) {
                if (sum % i == 0) {
                    isPrime = false;
                    break; // Jump statement as per experiment aim
                }
            }
        }
        System.out.println("Prime: " + (isPrime ? "Y" : "N"));

        // 4. Check if the sum is Armstrong
        int digits = String.valueOf(sum).length();
        int armstrongSum = 0;
        temp = sum;
        while (temp > 0) {
            int digit = temp % 10;
            armstrongSum += (int) Math.pow(digit, digits);
            temp /= 10;
        }
        // Note: 0 is technically considered an Armstrong number (0^1 = 0)
        boolean isArmstrong = (armstrongSum == sum);
        System.out.println("Armstrong: " + (isArmstrong ? "Y" : "N"));

        // 5. Check if the sum is Perfect
        int divisorSum = 0;
        for (int i = 1; i <= sum / 2; i++) {
            if (sum % i == 0) {
                divisorSum += i;
            }
        }
        boolean isPerfect = (sum > 0 && divisorSum == sum);
        System.out.println("Perfect: " + (isPerfect ? "Y" : "N"));

        sc.close();
    }
}